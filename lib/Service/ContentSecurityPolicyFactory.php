<?php

declare(strict_types=1);

namespace OCA\Esign\Service;

use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\IConfig;

/**
 * Builds the Content-Security-Policy for the page that hosts the eSign activities
 */
class ContentSecurityPolicyFactory {
	public function __construct(
		private ConfigService $config,
		private IConfig $systemConfig,
	) {
	}

	public function create(): ContentSecurityPolicy {
		$csp = new ContentSecurityPolicy();

		// pdf.js uses WebAssembly for some image decoders and a web worker for rendering
		$csp->allowEvalWasm(true);
		$csp->addAllowedWorkerSrcDomain("'self'");
		$csp->addAllowedWorkerSrcDomain('blob:');

		// The silent Keycloak SSO check is done in an iframe of the app itself
		$csp->addAllowedFrameDomain("'self'");
		if ($this->systemConfig->getSystemValueBool('esign_standalone', false)) {
			return $csp;
		}

		$entryPointOrigin = ConfigService::getOrigin($this->config->getEntryPointUrl());
		if ($entryPointOrigin !== null) {
			$csp->addAllowedConnectDomain($entryPointOrigin);
		}

		$keycloakOrigin = ConfigService::getOrigin($this->config->getKeycloakUrl());
		if ($keycloakOrigin !== null) {
			// Token requests and the Keycloak login status iframes
			$csp->addAllowedConnectDomain($keycloakOrigin);
			$csp->addAllowedFrameDomain($keycloakOrigin);
		}

		foreach ($this->config->getFrameOrigins() as $origin) {
			$origin = ConfigService::getOrigin($origin);
			if ($origin !== null) {
				$csp->addAllowedFrameDomain($origin);
			}
		}

		return $csp;
	}
}
