import { FormEvent, useEffect, useState } from 'react';
import { apiRequest, jsonOptions } from '../../services/api';

type MfaStatus = { enabled: boolean; mandatory: boolean; remainingRecoveryCodes: number };

export default function MfaManagement({ user, onLogout }: { user: { role: string }; onLogout: () => void }) {
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadStatus = async () => {
    try {
      setStatus(await apiRequest<MfaStatus>('/auth/mfa/status'));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossible de charger le statut MFA.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadStatus(); }, []);

  const disable = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/auth/mfa/disable', jsonOptions('POST', { password, code }));
      localStorage.removeItem('suguba-admin-token');
      onLogout();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Désactivation impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="settings-card">
      <h4>Authentification multifacteur (MFA)</h4>
      {loading ? <p className="settings-muted">Vérification du statut…</p> : status ? (
        <>
          <div className="settings-security-row">
            <span>Application TOTP</span>
            <span className={status.enabled ? 'settings-state good' : 'settings-state'}>{status.enabled ? 'Activée' : 'Non activée'}</span>
          </div>
          {status.enabled ? (
            <>
              <p className="settings-muted">La connexion exige un code de votre application d’authentification. {status.remainingRecoveryCodes} code(s) de récupération restent disponibles.</p>
              <form className="settings-form" onSubmit={disable}>
                <p className="settings-muted">La désactivation exige votre mot de passe et un code TOTP actuel. Toutes vos sessions seront ensuite révoquées.</p>
                <label>Mot de passe actuel<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
                <label>Code TOTP à 6 chiffres<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required /></label>
                <div className="settings-actions"><button className="settings-danger" disabled={submitting}>{submitting ? 'Désactivation…' : 'Désactiver la MFA'}</button></div>
              </form>
            </>
          ) : (
            <p className="settings-muted">{status.mandatory
              ? 'La MFA est obligatoire pour les privilèges de votre compte. Déconnectez-vous puis reconnectez-vous : le système vous guidera pour l’activer avant d’accéder à l’administration.'
              : 'La MFA n’est pas activée pour ce compte.'}</p>
          )}
        </>
      ) : null}
      {error && <p className="settings-error" role="alert">{error}</p>}
    </div>
  );
}
