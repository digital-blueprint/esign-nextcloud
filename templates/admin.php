<?php

declare(strict_types=1);

/** @var \OCP\IL10N $l */
/** @var array $_ */
?>
<form id="esign-admin-form" class="esign-admin">
	<div class="section">
		<h2><?php p($l->t('eSign service')); ?></h2>
		<p class="settings-hint">
			<?php p($l->t('The eSign activities are available for all users at %s once the eSign API and the Keycloak login are configured.', [$_['appUrl']])); ?>
		</p>
		<div class="esign-admin__field">
			<label for="esign-entry-point-url"><?php p($l->t('eSign API URL')); ?></label>
			<input type="url" id="esign-entry-point-url" name="entryPointUrl" placeholder="https://api.example.com" autocomplete="off">
			<p class="esign-admin__hint"><?php p($l->t('URL of the Relay API server that provides the eSign API.')); ?></p>
		</div>
	</div>

	<div class="section">
		<h2><?php p($l->t('Login (Keycloak)')); ?></h2>
		<p class="settings-hint">
			<?php p($l->t('The eSign API is accessed with a Keycloak token. If your Nextcloud login uses the same Keycloak, the existing single sign-on session is reused and no additional login is needed.')); ?>
		</p>
		<div class="esign-admin__field">
			<label for="esign-keycloak-url"><?php p($l->t('Keycloak URL')); ?></label>
			<input type="url" id="esign-keycloak-url" name="keycloakUrl" placeholder="https://auth.example.com/auth" autocomplete="off">
		</div>
		<div class="esign-admin__field">
			<label for="esign-keycloak-realm"><?php p($l->t('Realm')); ?></label>
			<input type="text" id="esign-keycloak-realm" name="keycloakRealm" autocomplete="off">
		</div>
		<div class="esign-admin__field">
			<label for="esign-keycloak-client-id"><?php p($l->t('Client ID')); ?></label>
			<input type="text" id="esign-keycloak-client-id" name="keycloakClientId" autocomplete="off">
			<p class="esign-admin__hint">
				<?php p($l->t('The client needs to be a public client which allows the origin of this Nextcloud as web origin and the following redirect URIs:')); ?>
				<code><?php p($_['redirectUri']); ?></code>, <code><?php p($_['silentCheckSsoUrl']); ?></code>
			</p>
		</div>
	</div>

	<div class="section">
		<h2><?php p($l->t('Signing')); ?></h2>
		<div class="esign-admin__field">
			<label for="esign-frame-origins"><?php p($l->t('Allowed iframe origins')); ?></label>
			<textarea id="esign-frame-origins" name="frameOrigins" rows="3" placeholder="https://service.a-trust.at"></textarea>
			<p class="esign-admin__hint"><?php p($l->t('One origin per line. Qualified signatures show the signing service (for example the A-Trust security layer or the PDF-AS server) in an iframe, which needs to be allowed by the Content-Security-Policy.')); ?></p>
		</div>
		<div class="esign-admin__field">
			<input type="checkbox" class="checkbox" id="esign-enable-annotations" name="enableAnnotations">
			<label for="esign-enable-annotations"><?php p($l->t('Allow adding annotations to documents before signing')); ?></label>
		</div>
		<fieldset class="esign-admin__field">
			<legend><?php p($l->t('Activities shown in the navigation')); ?></legend>
			<div id="esign-activities"></div>
		</fieldset>
	</div>

	<div class="section">
		<button type="submit" class="button primary"><?php p($l->t('Save')); ?></button>
	</div>
</form>
