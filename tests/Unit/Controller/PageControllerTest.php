<?php

declare(strict_types=1);

namespace OCA\Esign\Tests\Unit\Controller;

use OCA\Esign\Controller\PageController;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PageControllerTest extends TestCase {
	/**
	 * @return array<string, array{0: string, 1: string}>
	 */
	public static function languageProvider(): array {
		return [
			'german' => ['de', 'de'],
			'formal german' => ['de_DE', 'de'],
			'austrian german' => ['de-AT', 'de'],
			'english' => ['en', 'en'],
			'british english' => ['en_GB', 'en'],
			'unsupported language' => ['fr', 'en'],
			'empty' => ['', 'en'],
		];
	}

	#[DataProvider('languageProvider')]
	public function testMapLanguage(string $nextcloudLanguage, string $expected): void {
		$this->assertSame($expected, PageController::mapLanguage($nextcloudLanguage));
	}
}
