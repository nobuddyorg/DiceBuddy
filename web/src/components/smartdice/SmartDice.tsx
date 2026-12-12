'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { dieNotation } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { formatWholePercent } from '@/lib/format';
import { toasts } from '@/lib/toasts';
import { useAppState } from '@/state/AppState';
import {
  bluetoothSupport,
  defaultDie,
  dieFor,
  linkableDice,
  resultFor,
  type BluetoothSupport,
} from '@/smartdice/dice';
import { smartDice, type SmartDieState } from '@/smartdice/store';
import type { BluetoothLike } from '@/smartdice/vendor';

import { Card } from '../ui/Card';
import { input, primaryButton, secondaryButton } from '../ui/classes';

const NO_DICE: readonly SmartDieState[] = [];

function useSmartDice() {
  return useSyncExternalStore(
    smartDice.subscribe,
    smartDice.snapshot,
    () => NO_DICE,
  );
}

/** Read once on the client: what the browser offers does not change during a visit. */
function useSupport(): BluetoothSupport | undefined {
  return useSyncExternalStore(
    noChange,
    () =>
      bluetoothSupport(
        navigator as { readonly bluetooth?: unknown },
        window.isSecureContext,
      ),
    () => undefined,
  );
}
const noChange = () => () => {};

/**
 * Smart dice on the Roll page: connect Bluetooth dice, see their battery, and say which named die each one is, so its
 * rolls also count in that die's fairness test.
 */
export function SmartDicePanel() {
  const { t } = useI18n();
  const support = useSupport();
  const dice = useSmartDice();
  const [problem, setProblem] = useState('');

  const connect = async () => {
    setProblem('');
    const outcome = await smartDice.connect(
      (navigator as unknown as { bluetooth: BluetoothLike }).bluetooth,
    );
    if (outcome === 'failed') setProblem(t('smart.failed'));
  };

  return (
    <Card title={t('smart.title')} testId="smart-dice">
      <p className="text-sm text-muted-foreground">{t('smart.intro')}</p>
      {support === 'supported' ? (
        <div className="mt-3 space-y-3">
          <button
            type="button"
            className={`${primaryButton} w-full`}
            onClick={() => void connect()}
            data-testid="smart-connect"
          >
            {t('smart.connect')}
          </button>
          {problem && (
            <p
              role="alert"
              className="text-sm text-danger"
              data-testid="smart-problem"
            >
              {problem}
            </p>
          )}
          {dice.length > 0 && (
            <ul className="divide-y divide-border" data-testid="smart-list">
              {dice.map((die) => (
                <SmartDieRow key={die.id} die={die} />
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{t('smart.vendors')}</p>
        </div>
      ) : (
        support && (
          <p
            className="mt-3 rounded-lg border border-border px-3 py-2 text-sm"
            data-testid="smart-unsupported"
          >
            {t(support === 'insecure' ? 'smart.insecure' : 'smart.unsupported')}
          </p>
        )
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t('smart.privacy')}</p>
    </Card>
  );
}

function SmartDieRow({ die }: { die: SmartDieState }) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const links = app.settings.smartDiceLinks;
  const options = die.values ? linkableDice(app.namedDice, die.values) : [];
  const linked = options.some((record) => record.id === links[die.id])
    ? links[die.id]
    : '';
  const link = (id: string) => {
    const next = { ...links };
    if (id) next[die.id] = id;
    else delete next[die.id];
    app.updateSettings({ smartDiceLinks: next });
  };
  const battery =
    die.battery &&
    t(die.battery.charging ? 'smart.charging' : 'smart.battery', {
      percent: formatWholePercent(die.battery.level / 100, locale),
    });

  return (
    <li className="space-y-2 py-3" data-testid="smart-die">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold" data-testid="smart-die-name">
          {die.name}
        </span>
        <span
          className="text-xs text-muted-foreground"
          data-testid="smart-die-status"
        >
          {[t(`smart.status.${die.status}`), battery]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {die.values ? (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t('smart.countsAs')}</span>
          <select
            className={`${input} w-auto flex-1`}
            value={linked}
            onChange={(event) => link(event.target.value)}
            data-testid="smart-link"
          >
            <option value="">{dieNotation(defaultDie(die.values))}</option>
            {options.map((record) => (
              <option key={record.id} value={record.id}>
                {record.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        die.status === 'connected' && (
          <p className="text-sm text-muted-foreground">
            {t('smart.unknownType')}
          </p>
        )
      )}
      <div className="flex flex-wrap gap-2">
        {die.status === 'disconnected' && (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void smartDice.reconnect(die.id)}
            data-testid="smart-reconnect"
          >
            {t('smart.reconnect')}
          </button>
        )}
        <button
          type="button"
          className={secondaryButton}
          onClick={() => smartDice.disconnect(die.id)}
          data-testid="smart-disconnect"
        >
          {t('smart.disconnect')}
        </button>
      </div>
    </li>
  );
}

/**
 * Turns smart dice rolls into rolls of the current session, wherever one is in the app: a physical roll (source
 * 'manual', via 'bluetooth') of the linked named die or of the die it is. Leaving the extra disconnects the dice.
 */
export function SmartDiceRolls() {
  const { t } = useI18n();
  const app = useAppState();
  const appRef = useRef(app);
  useEffect(() => {
    appRef.current = app;
  }, [app]);

  useEffect(
    () =>
      smartDice.onRoll((smart, value) => {
        const current = appRef.current;
        const { settings, namedDice } = current;
        if (!smart.values) return;
        const die = dieFor(
          smart.values,
          settings.smartDiceLinks[smart.id],
          namedDice,
        );
        const result = resultFor(die, value);
        if (!result) return;
        void current.addRoll({
          pool: { entries: [{ die, count: 1 }] },
          results: [{ die, ...result }],
          source: 'manual',
          via: 'bluetooth',
          hidden: false,
        });
        toasts.show(
          t('smart.rolled', { die: smart.name, value: String(result.face) }),
        );
      }),
    [t],
  );
  useEffect(() => () => smartDice.disconnectAll(), []);
  return null;
}
