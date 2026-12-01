<?php

declare(strict_types=1);

namespace OCA\Esign\Tests\Unit\Service;

use InvalidArgumentException;
use OCA\Esign\Service\ConfigService;
use OCP\IAppConfig;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

class ConfigServiceTest extends TestCase {
	/** @var array<string, string> */
	private array $values = [];
	private IAppConfig&MockObject $appConfig;
	private ConfigService $service;

	protected function setUp(): void {
		$this->appConfig = $this->createMock(IAppConfig::class);
		$this->appConfig->method('getValueString')->willReturnCallback(
			fn (string $app, string $key, string $default = ''): string => $this->values[$key] ?? $default,
		);
		$this->appConfig->method('setValueString')->willReturnCallback(
			function (string $app, string $key, string $value): bool {
				$this->assertSame('esign', $app);
				$this->values[$key] = $value;
				return true;
			},
		);
		$this->service = new ConfigService($this->appConfig);
	}

	public function testDefaults(): void {
		$this->assertSame('', $this->service->getEntryPointUrl());
		$this->assertSame(['https://service.a-trust.at'], $this->service->getFrameOrigins());
		$this->assertTrue($this->service->isAnnotationsEnabled());
		$this->assertSame([], $this->service->getHiddenActivities());
		$this->assertFalse($this->service->hasKeycloakConfig());
		$this->assertFalse($this->service->isConfigured());
	}

	public function testUpdateSettingsNormalizesValues(): void {
		$this->service->updateSettings(
			' https://api.example.com/ ',
			'https://auth.example.com/auth/',
			'my-realm',
			'esign-nextcloud',
			['https://Service.A-Trust.at/path', ' ', 'http://pdf-as.localhost:8000'],
			false,
			['signature-verification', ''],
		);

		$this->assertSame('https://api.example.com', $this->service->getEntryPointUrl());
		$this->assertSame('https://auth.example.com/auth', $this->service->getKeycloakUrl());
		$this->assertSame('my-realm', $this->service->getKeycloakRealm());
		$this->assertSame('esign-nextcloud', $this->service->getKeycloakClientId());
		$this->assertSame(
			['https://service.a-trust.at', 'http://pdf-as.localhost:8000'],
			$this->service->getFrameOrigins(),
		);
		$this->assertFalse($this->service->isAnnotationsEnabled());
		$this->assertSame(['signature-verification'], $this->service->getHiddenActivities());
		$this->assertTrue($this->service->isConfigured());
		$this->assertSame([
			'entryPointUrl' => 'https://api.example.com',
			'keycloakUrl' => 'https://auth.example.com/auth',
			'keycloakRealm' => 'my-realm',
			'keycloakClientId' => 'esign-nextcloud',
			'frameOrigins' => ['https://service.a-trust.at', 'http://pdf-as.localhost:8000'],
			'enableAnnotations' => false,
			'hiddenActivities' => ['signature-verification'],
		], $this->service->getSettings());
	}

	public function testEmptyFrameOriginsAreStored(): void {
		$this->service->updateSettings('', '', '', '', [], true, []);
		$this->assertSame([], $this->service->getFrameOrigins());
	}

	/**
	 * @return array<string, array{0: array<int, mixed>, 1: string}>
	 */
	public static function invalidSettingsProvider(): array {
		return [
			'entry point without scheme' => [['api.example.com', '', '', '', [], true, []], 'entryPointUrl'],
			'entry point with javascript scheme' => [['javascript:alert(1)', '', '', '', [], true, []], 'entryPointUrl'],
			'keycloak with ftp scheme' => [['', 'ftp://auth.example.com', '', '', [], true, []], 'keycloakUrl'],
			'realm with spaces' => [['', '', 'my realm', '', [], true, []], 'keycloakRealm'],
			'client id with quotes' => [['', '', '', 'client"id', [], true, []], 'keycloakClientId'],
			'invalid frame origin' => [['', '', '', '', ['not an origin'], true, []], 'frameOrigins'],
			'invalid activity' => [['', '', '', '', [], true, ['<script>']], 'hiddenActivities'],
		];
	}

	/**
	 * @param array<int, mixed> $arguments
	 */
	#[DataProvider('invalidSettingsProvider')]
	public function testInvalidSettingsAreRejectedWithoutStoringAnything(array $arguments, string $field): void {
		try {
			$this->service->updateSettings(...$arguments);
			$this->fail('Expected an InvalidArgumentException');
		} catch (InvalidArgumentException $e) {
			$this->assertSame($field, $e->getMessage());
		}
		$this->assertSame([], $this->values);
	}

	/**
	 * @return array<string, array{0: string, 1: ?string}>
	 */
	public static function originProvider(): array {
		return [
			'https' => ['https://api.example.com/some/path?query', 'https://api.example.com'],
			'port' => ['http://localhost:8000/', 'http://localhost:8000'],
			'upper case' => ['HTTPS://API.Example.com', 'https://api.example.com'],
			'no scheme' => ['api.example.com', null],
			'other scheme' => ['ftp://api.example.com', null],
			'empty' => ['', null],
		];
	}

	#[DataProvider('originProvider')]
	public function testGetOrigin(string $url, ?string $expected): void {
		$this->assertSame($expected, ConfigService::getOrigin($url));
	}

	public function testAnnotationsCanBeDisabledWithOcc(): void {
		$this->values[ConfigService::KEY_ENABLE_ANNOTATIONS] = 'false';
		$this->assertFalse($this->service->isAnnotationsEnabled());
		$this->values[ConfigService::KEY_ENABLE_ANNOTATIONS] = 'yes';
		$this->assertTrue($this->service->isAnnotationsEnabled());
	}
}
