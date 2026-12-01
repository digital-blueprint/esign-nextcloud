<?php

declare(strict_types=1);

return [
	'routes' => [
		['name' => 'admin#update', 'url' => '/admin', 'verb' => 'PUT'],
		['name' => 'page#index', 'url' => '/', 'verb' => 'GET'],
		// Deep links to the activities, the routing is done by the app shell in the browser
		[
			'name' => 'page#index',
			'url' => '/{activity}',
			'verb' => 'GET',
			'postfix' => 'activity',
			'requirements' => ['activity' => '[a-z0-9-]+'],
		],
	],
];
