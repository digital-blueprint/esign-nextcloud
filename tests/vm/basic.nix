# https://wiki.nixos.org/wiki/NixOS_VM_tests
{
  pkgs25_11,
  pkgs26_05,
  pkgsUnstable,
  ...
}:

let
  inherit (pkgs26_05) lib;
  # Safe lookup on pkgs25_11 catching eval errors
  tryAttr2511 =
    name:
    if pkgs25_11 != null && builtins.hasAttr name pkgs25_11 then
      (
        let
          t = builtins.tryEval (builtins.getAttr name pkgs25_11);
        in
        if t.success then t.value else null
      )
    else
      null;

  # Make older Nextcloud derivations ignore override args introduced by newer modules.
  packageCompat =
    pkg:
    pkg
    // {
      override = _args: packageCompat pkg;
      overrideDerivation = f: packageCompat (pkg.overrideDerivation f);
    };

  compatPkg25_11 =
    name:
    let
      p = tryAttr2511 name;
    in
    if p != null then packageCompat p else null;

  # Nextcloud 32/33 come from 25.11, 34 from 26.05, 35 from unstable.
  pkg32 = compatPkg25_11 "nextcloud32";
  pkg33 = compatPkg25_11 "nextcloud33";
  pkg34 = pkgs26_05.nextcloud34 or null;
  pkg35 = pkgsUnstable.nextcloud35 or null;

  has32 = pkg32 != null;
  has33 = pkg33 != null;
  has34 = pkg34 != null;
  has35 = pkg35 != null;

  # Only the runtime files of the app. The frontend build (js/) is not tracked by git,
  # so it is only included if the flake is evaluated with a path: reference after "npm run build".
  esignApp = lib.fileset.toSource {
    root = ../..;
    fileset = lib.fileset.unions [
      ../../appinfo
      ../../css
      ../../img
      ../../l10n
      ../../lib
      ../../templates
      (lib.fileset.maybeMissing ../../js)
    ];
  };

  mkNode = pkg: name: {
    ${name} = _: {
      services.nextcloud = {
        enable = true;
        package = pkg;
        hostName = "localhost";
        config = {
          adminuser = "admin";
          adminpassFile = "/etc/nextcloud-adminpass";
          dbtype = "sqlite";
          dbname = "nextcloud";
        };
        extraApps = {
          esign = esignApp;
        };
        extraAppsEnable = true;
      };
      networking.firewall.allowedTCPPorts = [
        80
        443
      ];
      environment.etc."nextcloud-adminpass".text = "adminpass";
    };
  };

  node32 = if has32 then mkNode pkg32 "nextcloud32" else { };
  node33 = if has33 then mkNode pkg33 "nextcloud33" else { };
  node34 = if has34 then mkNode pkg34 "nextcloud34" else { };
  node35 = if has35 then mkNode pkg35 "nextcloud35" else { };

in
# Fail early if any required Nextcloud package is missing
assert (lib.assertMsg has32 "Missing required package: nextcloud32 (expected in pkgs25_11)");
assert (lib.assertMsg has33 "Missing required package: nextcloud33 (expected in pkgs25_11)");
assert (lib.assertMsg has34 "Missing required package: nextcloud34 (expected in pkgs26_05)");
assert (lib.assertMsg has35 "Missing required package: nextcloud35 (expected in pkgsUnstable)");

pkgs26_05.testers.nixosTest {
  name = "nextcloud_esign";
  nodes = node32 // node33 // node34 // node35;
  interactive.sshBackdoor.enable = true; # provides ssh-config & vsock access (needs host vsock support)
  testScript = ''
    print("Has32=${toString has32} Has33=${toString has33} Has34=${toString has34} Has35=${toString has35}")
    start_all()

    # Helper to test a Nextcloud node consistently
    def test_version(node, label, pkg_version):
        print(f"Testing Nextcloud {label} ({pkg_version})")
        node.wait_for_unit("phpfpm-nextcloud.service")
        node.wait_for_unit("nginx.service")
        node.succeed("curl -fsSL http://localhost/status.php | grep 'installed' | grep 'true'")
        node.succeed("sudo -u nextcloud nextcloud-occ app:list | grep -i esign || (echo 'App missing ({label})'; sudo -u nextcloud nextcloud-occ app:list; exit 1)")
        assert "200" in node.succeed("curl -s -o /dev/null -w '%{http_code}' http://localhost/login"), "Login page needs to show up!"
        node.succeed("sudo -u nextcloud nextcloud-occ status | grep -i 'version:'")

        # Configure the app
        node.succeed("sudo -u nextcloud nextcloud-occ config:app:set esign entry_point_url --value=https://api.example.com")
        node.succeed("sudo -u nextcloud nextcloud-occ config:app:set esign keycloak_url --value=https://auth.example.com/auth")
        node.succeed("sudo -u nextcloud nextcloud-occ config:app:set esign keycloak_realm --value=realm")
        node.succeed("sudo -u nextcloud nextcloud-occ config:app:set esign keycloak_client_id --value=client")

        # The app page allows the configured services in the Content-Security-Policy
        headers = node.succeed("curl -fsS -D - -o /tmp/esign.html http://admin:adminpass@localhost/index.php/apps/esign/").lower()
        csp = next(line for line in headers.splitlines() if line.startswith("content-security-policy:"))
        assert "https://api.example.com" in csp, f"eSign API missing in CSP: {csp}"
        assert "https://auth.example.com" in csp, f"Keycloak missing in CSP: {csp}"
        assert "'wasm-unsafe-eval'" in csp, f"WebAssembly missing in CSP: {csp}"
        node.succeed("grep -q '<dbp-esign-nextcloud-shell' /tmp/esign.html")

        # Deep links to the activities are served by the same page
        assert "200" in node.succeed("curl -s -o /dev/null -w '%{http_code}' http://admin:adminpass@localhost/index.php/apps/esign/qualified-pdf-upload"), "Activity deep link must work!"

        # Admin settings are validated
        put = "curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'OCS-APIRequest: true' -H 'Content-Type: application/json'"
        assert "400" in node.succeed(f"{put} -d '{{\"entryPointUrl\": \"nope\"}}' http://admin:adminpass@localhost/index.php/apps/esign/admin"), "Invalid settings must be rejected!"
        assert "200" in node.succeed(f"{put} -d '{{\"entryPointUrl\": \"https://api2.example.com\"}}' http://admin:adminpass@localhost/index.php/apps/esign/admin"), "Valid settings must be stored!"
        node.succeed("sudo -u nextcloud nextcloud-occ config:app:get esign entry_point_url | grep -q api2.example.com")

    ${
      if has32 then
        ''test_version(nextcloud32, "32", "${pkg32.version}")''
      else
        ''print("Skipping Nextcloud 32: package not present")''
    }

    ${
      if has33 then
        ''test_version(nextcloud33, "33", "${pkg33.version}")''
      else
        ''print("Skipping Nextcloud 33: package not present")''
    }

    ${
      if has34 then
        ''test_version(nextcloud34, "34", "${pkg34.version}")''
      else
        ''print("Skipping Nextcloud 34: package not present")''
    }
    ${
      if has35 then
        ''test_version(nextcloud35, "35", "${pkg35.version}")''
      else
        ''print("Skipping Nextcloud 35: package not present")''
    }
    print("ALL_TESTS_DONE")
  '';
}
