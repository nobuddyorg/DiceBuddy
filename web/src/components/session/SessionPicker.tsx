'use client';

import { useId, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { useAppState } from '@/state/AppState';

import {
  dangerButton,
  inlineButton,
  inlineForm,
  inlineInput,
  input,
  secondaryButton,
} from '../ui/classes';
import { Dialog } from '../ui/Dialog';

/** Which session is current: switch, start a new one, rename or delete it. */
export function SessionPicker() {
  const { t } = useI18n();
  const app = useAppState();
  const selectId = useId();
  const nameId = useId();
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState<string>();
  const plays = app.sessions.filter((session) => session.kind === 'play');
  const session = app.session;
  // A name half typed belongs to the session it was typed for: switching (here, from the palette, a new session) drops it,
  // or Rename would give it to the session switched to.
  const [draftFor, setDraftFor] = useState(session?.id);
  if (draftFor !== session?.id) {
    setDraftFor(session?.id);
    setDraft(undefined);
  }

  return (
    <div className="space-y-3" data-testid="session-picker">
      {!session && (
        <p className="text-sm text-muted-foreground" data-testid="session-none">
          {t('session.noneHint')}
        </p>
      )}
      {plays.length > 1 && (
        <div>
          <label htmlFor={selectId} className="text-sm font-semibold">
            {t('session.switch')}
          </label>
          <select
            id={selectId}
            className={`${input} mt-1`}
            value={session?.id ?? ''}
            onChange={(event) => app.selectSession(event.target.value)}
            data-testid="session-select"
          >
            {plays.map((play) => (
              <option key={play.id} value={play.id}>
                {play.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {session && (
        <form
          className={inlineForm}
          onSubmit={(event) => {
            event.preventDefault();
            if (draft?.trim())
              void app.updateSession({ ...session, name: draft.trim() });
            setDraft(undefined);
          }}
        >
          <label htmlFor={nameId} className="sr-only">
            {t('session.name')}
          </label>
          <input
            id={nameId}
            className={inlineInput}
            value={draft ?? session.name}
            onChange={(event) => setDraft(event.target.value)}
            data-testid="session-name"
          />
          <button
            type="submit"
            className={inlineButton}
            disabled={draft === undefined}
            data-testid="session-rename"
          >
            {t('session.rename')}
          </button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={secondaryButton}
          onClick={() => void app.newSession()}
          data-testid="session-new"
        >
          {t('session.new')}
        </button>
        {session && (
          <button
            type="button"
            className={dangerButton}
            onClick={() => setConfirming(true)}
            data-testid="session-delete"
          >
            {t('session.delete')}
          </button>
        )}
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('session.deleteTitle')}
        testId="session-delete-dialog"
      >
        <p>{t('session.deleteConfirm', { name: session?.name ?? '' })}</p>
        <div className="flex gap-2">
          <button
            type="button"
            className={dangerButton}
            onClick={() => {
              if (session) void app.deleteSession(session.id);
              setConfirming(false);
            }}
            data-testid="session-delete-confirm"
          >
            {t('session.delete')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setConfirming(false)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Dialog>
    </div>
  );
}
