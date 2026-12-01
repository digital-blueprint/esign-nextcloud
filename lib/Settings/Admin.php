<?php

declare(strict_types=1);

namespace OCA\Esign\Settings;

use OCA\Esign\AppInfo\Application;
use OCA\Esign\Service\ConfigService;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\IURLGenerator;
use OCP\Settings\ISettings;
use OCP\Util;

class Admin implements ISettings {
	public function __construct(
		private ConfigService $config,
		private IInitialState $initialState,
		private IURLGenerator $urlGenerator,
	) {
	}

	#[\Override]
	public function getForm(): TemplateResponse {
		$this->initialState->provideInitialState('admin-settings', $this->config->getSettings());
		Util::addTranslations(Application::APP_ID);
		Util::addStyle(Application::APP_ID, 'admin');
		Util::addScript(Application::APP_ID, 'esign-admin');

		return new TemplateResponse(Application::APP_ID, 'admin', [
			'silentCheckSsoUrl' => $this->urlGenerator->getAbsoluteURL(
				$this->urlGenerator->linkTo(Application::APP_ID, 'js/silent-check-sso.html'),
			),
			'appUrl' => $this->urlGenerator->linkToRouteAbsolute('esign.page.index'),
			// The activities can be reached with and without "index.php" in the URL
			'redirectUri' => rtrim($this->urlGenerator->getAbsoluteURL('/'), '/') . '/*',
		]);
	}

	#[\Override]
	public function getSection(): string {
		return Application::APP_ID;
	}

	#[\Override]
	public function getPriority(): int {
		return 50;
	}
}
