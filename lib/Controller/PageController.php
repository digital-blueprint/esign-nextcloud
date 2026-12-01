<?php

declare(strict_types=1);

namespace OCA\Esign\Controller;

use OCA\Esign\AppInfo\Application;
use OCA\Esign\Service\ConfigService;
use OCA\Esign\Service\ContentSecurityPolicyFactory;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserSession;
use OCP\L10N\IFactory;
use OCP\Util;

class PageController extends Controller {
	/** Languages the eSign activities are translated to, the first one is the fallback */
	public const SUPPORTED_LANGUAGES = ['en', 'de'];

	public function __construct(
		IRequest $request,
		private ConfigService $config,
		private ContentSecurityPolicyFactory $cspFactory,
		private IInitialState $initialState,
		private IFactory $l10nFactory,
		private IUserSession $userSession,
		private IGroupManager $groupManager,
		private IURLGenerator $urlGenerator,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	/**
	 * Shows the eSign activities. The activity in the URL is handled by the app shell in the browser.
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function index(string $activity = ''): TemplateResponse {
		$this->initialState->provideInitialState('config', $this->getShellConfig());

		Util::addTranslations(Application::APP_ID);
		Util::addStyle(Application::APP_ID, 'esign');
		Util::addScript(Application::APP_ID, 'esign-main');

		$response = new TemplateResponse(Application::APP_ID, 'main');
		$response->setContentSecurityPolicy($this->cspFactory->create());

		return $response;
	}

	/**
	 * Maps a Nextcloud language code like "de_AT" to a language supported by the eSign activities
	 */
	public static function mapLanguage(string $language): string {
		$language = strtolower(str_replace('-', '_', $language));
		$base = explode('_', $language)[0];

		return in_array($base, self::SUPPORTED_LANGUAGES, true) ? $base : self::SUPPORTED_LANGUAGES[0];
	}

	/**
	 * @return array<string, mixed>
	 */
	private function getShellConfig(): array {
		$user = $this->userSession->getUser();
		$isAdmin = $user !== null && $this->groupManager->isAdmin($user->getUID());

		return [
			'lang' => self::mapLanguage($this->l10nFactory->findLanguage(Application::APP_ID)),
			'entryPointUrl' => $this->config->getEntryPointUrl(),
			'keycloak' => $this->config->hasKeycloakConfig() ? [
				'url' => $this->config->getKeycloakUrl(),
				'realm' => $this->config->getKeycloakRealm(),
				'clientId' => $this->config->getKeycloakClientId(),
			] : null,
			'enableAnnotations' => $this->config->isAnnotationsEnabled(),
			'hiddenActivities' => $this->config->getHiddenActivities(),
			'configured' => $this->config->isConfigured(),
			'adminSettingsUrl' => $isAdmin
				? $this->urlGenerator->linkToRoute('settings.AdminSettings.index', ['section' => Application::APP_ID])
				: null,
		];
	}
}
