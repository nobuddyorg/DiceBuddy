'use client';

import { useRef, useState } from 'react';

import { PoolBuilder } from '@/components/roll/PoolBuilder';
import { FeatureNote } from '@/components/settings/Features';
import { ReadCode, ShowCode } from '@/components/share/CodeExchange';
import { PlayerBadge } from '@/components/session/PlayerTurn';
import { Card } from '@/components/ui/Card';
import { input, primaryButton, secondaryButton } from '@/components/ui/classes';
import { Formula, InfoButton, Inputs } from '@/components/ui/Info';
import { useI18n } from '@/i18n/useI18n';
import { SignalError } from '@/share/signal';
import {
  resolveRoll,
  type Participant,
  type SharedRoll,
} from '@/share/protocol';
import { useSharedSession } from '@/share/useSharedSession';
import { useAppState } from '@/state/AppState';

function SharedLog({
  log,
  participants,
}: {
  log: readonly SharedRoll[];
  participants: readonly Participant[];
}) {
  const { t } = useI18n();
  if (log.length === 0)
    return (
      <p className="text-sm text-muted-foreground">{t('session.noRolls')}</p>
    );
  return (
    <ol
      className="max-h-80 divide-y divide-border overflow-auto"
      data-testid="shared-log"
    >
      {[...log].reverse().map((roll) => {
        const resolved = resolveRoll(roll);
        const who = participants.find((p) => p.id === roll.playerId);
        const faces = resolved?.faces.map((f) => f.face) ?? [];
        const total = faces.every((f) => typeof f === 'number')
          ? faces.reduce<number>((a, f) => a + Number(f), 0)
          : undefined;
        return (
          <li
            key={roll.rollNumber}
            className="flex gap-3 py-2 text-sm"
            data-testid="shared-roll"
          >
            <span className="w-8 text-right text-muted-foreground tabular">
              #{roll.rollNumber}
            </span>
            <span className="flex-1">
              <span className="font-mono font-semibold">{roll.notation}</span> [
              {faces.map(String).join(', ')}]
              {total !== undefined && <strong> = {total}</strong>}
              {who && (
                <span className="block text-xs text-muted-foreground">
                  {who.name}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function CommitmentInfo({ commitment }: { commitment: string }) {
  const { t } = useI18n();
  return (
    <div
      className="flex items-start justify-between gap-2"
      data-figure
      data-testid="commitment"
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('fair.commitment')}
        </div>
        <div className="break-all font-mono text-xs">{commitment}</div>
      </div>
      <InfoButton title={t('fair.title')}>
        <p>{t('fair.explain')}</p>
        <Formula>{'commitment = SHA-256(hostSeed)'}</Formula>
        <Formula>
          {
            'roll n = HMAC-SHA256(hostSeed, guestSeeds | n) → rejection sampling'
          }
        </Formula>
        <Inputs
          rows={[[t('fair.commitment'), `${commitment.slice(0, 16)}…`]]}
        />
      </InfoButton>
    </div>
  );
}

export default function SharePage() {
  const { t, tCount } = useI18n();
  const app = useAppState();
  const shared = useSharedSession();
  const [name, setName] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const [sessionName, setSessionName] = useState('');
  const [error, setError] = useState('');
  const [notation, setNotation] = useState(app.settings.lastPool);
  const state = shared.state;

  const guard = (action: () => Promise<void>) =>
    void action().then(
      () => setError(''),
      (problem: unknown) => {
        if (problem instanceof SignalError) {
          setError(t(`share.codeError.${problem.reason}`));
          return;
        }
        // The message stays general; the browser's own reason goes to its console, where it can be looked up.
        console.error('Shared session connection failed:', problem);
        setError(t('share.connectError'));
      },
    );

  return (
    <div className="space-y-4" data-testid="share-page">
      <h1 className="text-2xl font-bold">{t('share.title')}</h1>
      {/* Never gated: whoever was invited lands here with the extras off, and the others at the table are waiting. */}
      <FeatureNote feature="share" text={t('features.shareOff')} />
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-danger px-3 py-2 text-sm"
          data-testid="share-error"
        >
          {error}
        </p>
      )}

      {state.role === 'idle' && (
        <Card title={t('share.start')}>
          <p className="mb-3 text-sm">{t('share.intro')}</p>
          <label className="block text-sm font-semibold">
            {t('share.yourName')}
            <input
              className={`${input} mt-1`}
              ref={nameRef}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={30}
              autoComplete="nickname"
              data-testid="share-name"
            />
          </label>
          <label className="mt-3 block text-sm font-semibold">
            {t('share.sessionName')}
            <input
              className={`${input} mt-1`}
              value={sessionName}
              onChange={(event) => setSessionName(event.target.value)}
              maxLength={40}
              placeholder={t('share.sessionPlaceholder')}
              data-testid="share-session-name"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                // Said, not a greyed-out button that leaves you guessing why; as joining does.
                if (!name.trim()) {
                  setError(t('share.nameFirst'));
                  nameRef.current?.focus();
                  return;
                }
                guard(() =>
                  shared.startHost(
                    name.trim(),
                    sessionName.trim() || t('share.sessionPlaceholder'),
                  ),
                );
              }}
              data-testid="share-host"
            >
              {t('share.host')}
            </button>
          </div>
          <div className="mt-4 border-t border-border pt-3">
            <ReadCode
              title={t('share.joinTitle')}
              onCode={(code) => {
                if (name.trim())
                  guard(() => shared.joinWithOffer(name.trim(), code));
                else {
                  setError(t('share.nameFirst'));
                  nameRef.current?.focus();
                }
              }}
              testId="join-offer"
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {t(app.settings.stun ? 'share.stunOn' : 'share.stunOff')}
          </p>
        </Card>
      )}

      {state.role === 'host' && (
        <>
          <Card
            title={t('share.hosting', { name: state.sessionName })}
            testId="share-host-card"
          >
            <CommitmentInfo commitment={state.commitment} />
            <h2 className="mt-4 font-semibold">{t('share.participants')}</h2>
            <ul className="mt-1 space-y-1" data-testid="share-participants">
              {shared.participants(state).map((participant) => {
                const guest = state.guests.get(participant.id);
                return (
                  <li
                    key={participant.id}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <PlayerBadge
                      colour={participant.colour}
                      name={participant.name}
                    />
                    <span
                      className="text-muted-foreground"
                      data-testid="participant-status"
                    >
                      {guest
                        ? t(`share.status.${guest.status}`)
                        : t('share.you')}
                    </span>
                  </li>
                );
              })}
            </ul>
            {!state.revealed &&
              (state.pending ? (
                <div className="mt-4 space-y-4 border-t border-border pt-3">
                  <ShowCode
                    code={state.pending.code}
                    title={t('share.offerTitle')}
                    testId="host-offer"
                  />
                  <ReadCode
                    title={t('share.answerTitle')}
                    onCode={(code) => guard(() => shared.completeInvite(code))}
                    testId="host-answer"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className={`${secondaryButton} mt-4`}
                  onClick={() => guard(() => shared.inviteGuest())}
                  data-testid="share-invite"
                >
                  {t('share.invite')}
                </button>
              ))}
          </Card>
          <Card title={t('share.rolls')}>
            {!state.revealed && (
              <div className="mb-4 space-y-3">
                <PoolBuilder
                  notation={notation}
                  onChange={setNotation}
                  testId="share-builder"
                />
                <button
                  type="button"
                  className={`${primaryButton} w-full`}
                  onClick={() => void shared.hostRoll(notation, state.me.id)}
                  data-testid="share-roll"
                >
                  {t('roll.roll')}
                </button>
              </div>
            )}
            <SharedLog
              log={state.log}
              participants={shared.participants(state)}
            />
          </Card>
          <Card title={t('fair.end')}>
            {state.revealed ? (
              <p className="text-sm" data-testid="host-revealed">
                {t('fair.revealedHost')}{' '}
                <span className="break-all font-mono text-xs">
                  {state.seed}
                </span>
              </p>
            ) : (
              <>
                <p className="mb-3 text-sm">{t('fair.endHelp')}</p>
                <button
                  type="button"
                  className={primaryButton}
                  onClick={shared.reveal}
                  data-testid="share-reveal"
                >
                  {t('fair.reveal')}
                </button>
              </>
            )}
            <button
              type="button"
              className={`${secondaryButton} mt-3`}
              onClick={shared.leave}
            >
              {t('share.leave')}
            </button>
          </Card>
        </>
      )}

      {state.role === 'guest' && (
        <>
          <Card
            title={state.sessionName ?? t('share.joining')}
            testId="share-guest-card"
          >
            <p
              className="text-sm font-semibold"
              role="status"
              data-testid="guest-status"
            >
              {t(`share.status.${state.status}`)}
            </p>
            {state.status === 'disconnected' && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t('share.lostHelp')}
              </p>
            )}
            {state.status === 'failed' && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t('share.failedHelp')}
              </p>
            )}
            {state.answerCode && state.status === 'connecting' && (
              <div className="mt-3">
                <ShowCode
                  code={state.answerCode}
                  title={t('share.answerShow')}
                  testId="guest-answer"
                />
              </div>
            )}
            {(state.status === 'disconnected' || state.status === 'failed') && (
              <div className="mt-3">
                <ReadCode
                  title={t('share.rejoin')}
                  onCode={(code) =>
                    guard(() => shared.joinWithOffer(state.me.name, code))
                  }
                  testId="rejoin-offer"
                />
              </div>
            )}
            {state.commitment && (
              <div className="mt-3">
                <CommitmentInfo commitment={state.commitment} />
              </div>
            )}
            {state.verification && (
              <p
                className={`mt-3 rounded-lg border px-3 py-2 font-semibold ${state.verification.kind === 'verified' ? 'border-accent bg-accent/10' : 'border-danger text-danger'}`}
                data-testid="verification"
              >
                {state.verification.kind === 'verified'
                  ? tCount('fair.verified', state.verification.rolls)
                  : state.verification.kind === 'badSeed'
                    ? t('fair.badSeed')
                    : t('fair.mismatch', {
                        roll: state.verification.rollNumber,
                      })}
              </p>
            )}
          </Card>
          {state.status === 'connected' && !state.verification && (
            <Card title={t('share.yourRoll')}>
              <div className="space-y-3">
                <PoolBuilder
                  notation={notation}
                  onChange={setNotation}
                  testId="share-builder"
                />
                <button
                  type="button"
                  className={`${primaryButton} w-full`}
                  onClick={() => shared.requestRoll(notation)}
                  data-testid="share-request-roll"
                >
                  {t('roll.roll')}
                </button>
              </div>
            </Card>
          )}
          <Card title={t('share.rolls')}>
            <SharedLog log={state.log} participants={state.participants} />
          </Card>
          <button
            type="button"
            className={secondaryButton}
            onClick={shared.leave}
          >
            {t('share.leave')}
          </button>
        </>
      )}
    </div>
  );
}
