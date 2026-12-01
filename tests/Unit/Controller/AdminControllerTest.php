<?php

declare(strict_types=1);

namespace OCA\Esign\Tests\Unit\Controller;

use InvalidArgumentException;
use OCA\Esign\Controller\AdminController;
use OCA\Esign\Service\ConfigService;
use OCP\AppFramework\Http;
use OCP\IL10N;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;

class AdminControllerTest extends TestCase {
	private function createController(ConfigService $config): AdminController {
		$l10n = $this->createMock(IL10N::class);
		$l10n->method('t')->willReturnArgument(0);
		return new AdminController($this->createMock(IRequest::class), $config, $l10n);
	}

	public function testUpdateReturnsTheStoredSettings(): void {
		$settings = ['entryPointUrl' => 'https://api.example.com'];
		$config = $this->createMock(ConfigService::class);
		$config->expects($this->once())->method('updateSettings')->with(
			'https://api.example.com', '', '', '', ['https://service.a-trust.at'], false, ['signature-verification'],
		);
		$config->method('getSettings')->willReturn($settings);

		$response = $this->createController($config)->update(
			'https://api.example.com', '', '', '', ['https://service.a-trust.at'], false, ['signature-verification'],
		);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($settings, $response->getData());
	}

	public function testInvalidSettingsReturnABadRequest(): void {
		$config = $this->createMock(ConfigService::class);
		$config->method('updateSettings')->willThrowException(new InvalidArgumentException('keycloakUrl'));
		$config->expects($this->never())->method('getSettings');

		$response = $this->createController($config)->update('', 'nope');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame('keycloakUrl', $response->getData()['field']);
		$this->assertStringContainsString('Keycloak URL', $response->getData()['message']);
	}
}
