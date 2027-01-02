import type { AccessDenied, Me } from '@radarepp/schema';
import { lazy, useCallback, useEffect, useState } from 'react';
import { auth, loadMe } from './access.js';
import { SetUpSecondStep } from './SetUpSecondStep.js';
import { SignIn } from './SignIn.js';
import { Screen } from './signs.js';
import { base } from './base.js';

const Administrator = lazy(async () => ({
  default: (await import('./Administrator.js')).Administrator,
}));
const Manager = lazy(async () => ({ default: (await import('./Manager.js')).Manager }));

type State = Me | AccessDenied | { code: 'LOADING' | 'OFFLINE' };

export function App() {
  const [state, setState] = useState<State>({ code: 'LOADING' });

  const refresh = useCallback(() => {
    loadMe().then(setState, () => {
      setState({ code: 'OFFLINE' });
    });
  }, []);
  useEffect(refresh, [refresh]);

  const code = 'code' in state ? state.code : undefined;
  const elsewhere =
    code === 'OTHER_ADDRESS' && 'address' in state
      ? state.address
      : // An address of no account.
        code === 'ADMINISTRATOR' && base && location.origin;
  useEffect(() => {
    if (elsewhere) location.replace(`${elsewhere}/`);
  }, [elsewhere]);

  async function signOut() {
    await auth.signOut();
    refresh();
  }

  if (!('code' in state)) {
    return <Manager me={state} onChange={refresh} onSignOut={() => void signOut()} />;
  }
  switch (state.code) {
    case 'LOADING':
      return null;
    case 'SIGN_IN_REQUIRED':
      return <SignIn onDone={refresh} />;
    case 'COMPANY_REQUIRED':
      return (
        <Screen scene="warning">
          <h1>Tu cuenta no está activa</h1>
          <p>Avisale a quien administra RadarEPP.</p>
          <button className="pill" onClick={() => void signOut()}>
            Cerrar sesión
          </button>
        </Screen>
      );
    // On its way to the address of its account.
    case 'OTHER_ADDRESS':
      return null;
    // Who runs the platform cannot go on without it.
    case 'SECOND_STEP_REQUIRED':
      return (
        <SetUpSecondStep
          back={
            <button className="link" onClick={() => void signOut()}>
              Cerrar sesión
            </button>
          }
          onDone={refresh}
        />
      );
    case 'ADMINISTRATOR':
      return base ? null : <Administrator access={state.access} onSignOut={() => void signOut()} />;
    case 'OFFLINE':
      return (
        <Screen scene="warning">
          <h1>No hay conexión</h1>
          <p>No se pudo hablar con el servidor.</p>
          <button className="pill" onClick={refresh}>
            Intentar de nuevo
          </button>
        </Screen>
      );
  }
}
