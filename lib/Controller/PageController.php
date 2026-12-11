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
use OCP\IConfig;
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
		private IConfig $systemConfig,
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
		$response->addHeader('Cache-Control', 'no-store');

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
		$standalone = $this->systemConfig->getSystemValueBool('esign_standalone', false);
		$secret = $standalone ? $this->systemConfig->getSystemValueString('esign_standalone_secret', '') : '';
		$sessionAuth = null;
		if ($user !== null && strlen($secret) >= 32) {
			$claims = base64_encode(json_encode([
				'uid' => $user->getUID(),
				'exp' => time() + 3600,
				'sign' => $this->groupManager->isInGroup($user->getUID(), 'esign-signers'),
			], JSON_THROW_ON_ERROR));
			$sessionAuth = [
				'login-status' => 'logged-in',
				'user-id' => $user->getUID(),
				'user-full-name' => $user->getDisplayName(),
				'token' => $claims . '.' . hash_hmac('sha256', $claims, $secret),
			];
		}

		return [
			'lang' => self::mapLanguage($this->l10nFactory->findLanguage(Application::APP_ID)),
			'entryPointUrl' => $standalone
				? rtrim($this->urlGenerator->getWebroot(), '/') . '/exapps/esign_backend'
				: $this->config->getEntryPointUrl(),
			'keycloak' => !$standalone && $this->config->hasKeycloakConfig() ? [
				'url' => $this->config->getKeycloakUrl(),
				'realm' => $this->config->getKeycloakRealm(),
				'clientId' => $this->config->getKeycloakClientId(),
			] : null,
			'enableAnnotations' => !$standalone && $this->config->isAnnotationsEnabled(),
			'standalone' => $standalone,
			'sessionAuth' => $sessionAuth,
			'hiddenActivities' => $this->config->getHiddenActivities(),
			'configured' => $standalone ? $sessionAuth !== null : $this->config->isConfigured(),
			'adminSettingsUrl' => $isAdmin
				? $this->urlGenerator->linkToRoute('settings.AdminSettings.index', ['section' => Application::APP_ID])
				: null,
		];
	}
}
