{
  pkgs,
  ...
}:

{
  # More config is provided by input shared

  # https://devenv.sh/packages/
  packages = with pkgs; [
    libxml2 # for xmllint
    (python3.withPackages (ps: [ ps.playwright ]))
    playwright-driver.browsers
    libwebp # for cwebp
  ];

  env.PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";

  # https://devenv.sh/supported-languages/javascript/
  languages.javascript.package = pkgs.nodejs_24;

  enterShell = ''
    echo "🛠️ eSign Nextcloud app dev shell"
  '';

  # https://devenv.sh/git-hooks/
  git-hooks = {
    excludes = [
      "appinfo/signature.json"
      "docker/sample-files"
      "js/"
      "vendor/"
    ];
    hooks = {
      # Check that all strings are translated and the generated l10n files are up to date
      l10n = {
        enable = true;
        name = "l10n";
        description = "Check the Nextcloud translations";
        entry = "node scripts/l10n.mjs --check";
        language = "system";
        pass_filenames = false;
        files = "(^src/.*\\.js$|^lib/.*\\.php$|^templates/.*\\.php$|^l10n/)";
        stages = [ "pre-commit" ];
      };
    };
  };

  # See full reference at https://devenv.sh/reference/options/
}
