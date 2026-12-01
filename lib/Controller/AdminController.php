<?php

declare(strict_types=1);

namespace OCA\Esign\Controller;

use InvalidArgumentException;
use OCA\Esign\AppInfo\Application;
use OCA\Esign\Service\ConfigService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IL10N;
use OCP\IRequest;

/**
 * Stores the admin settings, only accessible for admins
 */
class AdminController extends Controller {
	public function __construct(
		IRequest $request,
		private ConfigService $config,
		private IL10N $l10n,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	/**
	 * @param list<string> $frameOrigins
	 * @param list<string> $hiddenActivities
	 */
	public function update(
		string $entryPointUrl = '',
		string $keycloakUrl = '',
		string $keycloakRealm = '',
		string $keycloakClientId = '',
		array $frameOrigins = [],
		bool $enableAnnotations = true,
		array $hiddenActivities = [],
	): JSONResponse {
		try {
			$this->config->updateSettings(
				$entryPointUrl,
				$keycloakUrl,
				$keycloakRealm,
				$keycloakClientId,
				array_map('strval', $frameOrigins),
				$enableAnnotations,
				array_map('strval', $hiddenActivities),
			);
		} catch (InvalidArgumentException $e) {
			return new JSONResponse([
				'field' => $e->getMessage(),
				'message' => $this->getErrorMessage($e->getMessage()),
			], Http::STATUS_BAD_REQUEST);
		}

		return new JSONResponse($this->config->getSettings());
	}

	private function getErrorMessage(string $field): string {
		return match ($field) {
			'entryPointUrl' => $this->l10n->t('The eSign API URL is not a valid http(s) URL. Nothing was saved.'),
			'keycloakUrl' => $this->l10n->t('The Keycloak URL is not a valid http(s) URL. Nothing was saved.'),
			'keycloakRealm' => $this->l10n->t('The Keycloak realm contains invalid characters. Nothing was saved.'),
			'keycloakClientId' => $this->l10n->t('The Keycloak client ID contains invalid characters. Nothing was saved.'),
			'frameOrigins' => $this->l10n->t('An allowed iframe origin is not a valid http(s) URL. Nothing was saved.'),
			default => $this->l10n->t('The settings are invalid. Nothing was saved.'),
		};
	}
}
