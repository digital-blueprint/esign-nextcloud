<?php

declare(strict_types=1);

namespace OCA\Esign\Tests\Unit\Service;

use OCA\Esign\Service\ConfigService;
use OCA\Esign\Service\ContentSecurityPolicyFactory;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;

class ContentSecurityPolicyFactoryTest extends TestCase {
	/**
	 * @return array<string, string>
	 */
	private function buildDirectives(ConfigService $config, bool $standalone = false): array {
		$systemConfig = $this->createMock(IConfig::class);
		$systemConfig->method('getSystemValueBool')->with('esign_standalone', false)->willReturn($standalone);
		$policy = (new ContentSecurityPolicyFactory($config, $systemConfig))->create()->buildPolicy();
		$directives = [];
		foreach (explode(';', $policy) as $directive) {
			$parts = explode(' ', trim($directive), 2);
			if ($parts[0] !== '') {
				$directives[$parts[0]] = $parts[1] ?? '';
			}
		}
		return $directives;
	}

	public function testConfiguredOriginsAreAllowed(): void {
		$config = $this->createMock(ConfigService::class);
		$config->method('getEntryPointUrl')->willReturn('https://api.example.com/');
		$config->method('getKeycloakUrl')->willReturn('https://auth.example.com/auth');
		$config->method('getFrameOrigins')->willReturn(['https://service.a-trust.at', 'http://pdf-as.localhost:8000']);

		$directives = $this->buildDirectives($config);

		$this->assertStringContainsString('https://api.example.com', $directives['connect-src']);
		$this->assertStringContainsString('https://auth.example.com', $directives['connect-src']);
		$this->assertStringContainsString("'self'", $directives['frame-src']);
		$this->assertStringContainsString('https://auth.example.com', $directives['frame-src']);
		$this->assertStringContainsString('https://service.a-trust.at', $directives['frame-src']);
		$this->assertStringContainsString('http://pdf-as.localhost:8000', $directives['frame-src']);
		$this->assertStringContainsString("'self'", $directives['worker-src']);
		$this->assertStringContainsString('blob:', $directives['worker-src']);
		$this->assertStringContainsString("'wasm-unsafe-eval'", $directives['script-src']);
		$this->assertStringNotContainsString("'unsafe-eval'", $directives['script-src']);
	}

	public function testUnconfiguredAppOnlyAllowsItself(): void {
		$config = $this->createMock(ConfigService::class);
		$config->method('getEntryPointUrl')->willReturn('');
		$config->method('getKeycloakUrl')->willReturn('');
		$config->method('getFrameOrigins')->willReturn([]);

		$directives = $this->buildDirectives($config);

		$this->assertSame("'self'", $directives['connect-src']);
		$this->assertSame("'self'", $directives['frame-src']);
	}

	public function testStandaloneIgnoresExternalOrigins(): void {
		$config = $this->createMock(ConfigService::class);
		$config->expects($this->never())->method('getEntryPointUrl');
		$config->expects($this->never())->method('getKeycloakUrl');
		$config->expects($this->never())->method('getFrameOrigins');

		$directives = $this->buildDirectives($config, true);
		$this->assertSame("'self'", $directives['connect-src']);
		$this->assertSame("'self'", $directives['frame-src']);
	}
}
