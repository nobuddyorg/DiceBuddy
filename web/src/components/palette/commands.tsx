'use client';

import { useEffect, useState } from 'react';

import { diceCount, type Pool } from '@/engine/dice';
import { summarize, sumDistribution } from '@/engine/distribution';
import { formatPool } from '@/engine/notation';
import { headToHead } from '@/engine/versus';
import type { TranslationKey } from '@/i18n/I18nProvider';
import { resolveTranslationKey } from '@/i18n/translate';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  cheapToPreview,
  parseIntent,
  parseVersus,
  type Searchable,
} from '@/lib/paletteQuery';
import type { ShortcutId } from '@/lib/shortcuts';
import { THEME_PREFERENCES, useTheme } from '@/appearance/useTheme';
import {
  dictionaryFor,
  LANGUAGES,
  loadDictionary,
  nativeName,
} from '@/i18n/languages';
import { answer } from '@/state/calculator';
import { useAppState } from '@/state/AppState';
import { FEATURES, type Feature } from '@/storage/schema';

import { MiniDistribution } from './MiniDistribution';
import type { PowerIconName } from './PowerIcon';
import { usePowerTools } from './usePowerTools';

export type CommandGroup =
  | 'dice'
  | 'actions'
  | 'favourites'
  | 'namedDice'
  | 'sessions'
  | 'pages'
  | 'settings';

export const COMMAND_GROUPS: readonly CommandGroup[] = [
  'dice',
  'actions',
  'favourites',
  'namedDice',
  'sessions',
  'pages',
  'settings',
];

export interface Command extends Searchable {
  readonly id: string;
  readonly group: CommandGroup;
  readonly icon: PowerIconName;
  /** Quiet text at the end: the notation, the state a switch is in. */
  readonly hint?: string;
  /** A second line: the odds of a typed question, a picture of a pool's distribution. */
  readonly detail?: React.ReactNode;
  readonly shortcut?: ShortcutId;
  /** Shown above everything, whatever the ranking: what the typed text itself asks for. */
  readonly pinned?: boolean;
  run(): void;
}

// Every registered language's words find a command too: a German speaker who types "calculator" still gets there.
// The dictionaries not at hand yet are fetched when the palette opens (useAllDictionaries).
const inEveryLanguage = (key: TranslationKey) =>
  LANGUAGES.map(dictionaryFor)
    .map((dictionary) => dictionary && resolveTranslationKey(dictionary, key))
    .filter((text): text is string => text !== undefined);

/** Fetches every language's dictionary, once the palette is open, and renders again when they are here. */
function useAllDictionaries(): void {
  const [, setArrived] = useState(false);
  useEffect(() => {
    let current = true;
    void Promise.allSettled(LANGUAGES.map(loadDictionary)).then(() => {
      if (current) setArrived(true);
    });
    return () => {
      current = false;
    };
  }, []);
}

function PoolPreview({ pool }: { pool: Pool }) {
  const sum = sumDistribution(pool);
  if (sum.kind !== 'sum') return null;
  return (
    <MiniDistribution
      distribution={sum.distribution}
      highlighted={() => false}
      className="h-5 w-full max-w-48"
    />
  );
}

/** Everything the palette offers for `query`: what the text itself asks for first, then every command there is. */
export function useCommands(query: string, close: () => void): Command[] {
  useAllDictionaries();
  const { t, locale, language, setLanguage } = useI18n();
  const app = useAppState();
  const { preference, setThemePreference } = useTheme();
  const { actions, openQuickRoll, openShortcuts } = usePowerTools();
  const features = app.settings.features;
  const valid = (notation: string) => app.parse(notation).ok;
  // Each command closes the palette first, so focus goes back where it was before anything moves it.
  const act = (run: () => unknown) => () => {
    close();
    void run();
  };

  const commands: Command[] = [];

  // Odds lab: "3d6 vs 2d10" opens both pools in the Calculator, head to head.
  const versus = features.oddsLab ? parseVersus(query, valid) : undefined;
  if (versus) {
    const pools = versus.map((notation) => app.parse(notation));
    const [a, b] = pools.map((parsed, index) =>
      parsed.ok ? formatPool(parsed.pool) : versus[index],
    );
    const [left, right] = pools.map((parsed) =>
      parsed.ok && cheapToPreview(parsed.pool)
        ? sumDistribution(parsed.pool)
        : undefined,
    );
    const odds =
      left?.kind === 'sum' && right?.kind === 'sum'
        ? headToHead(left.distribution, right.distribution)
        : undefined;
    commands.push({
      id: 'intent-versus',
      group: 'dice',
      icon: 'calculator',
      pinned: true,
      label: t('palette.versus', { a, b }),
      hint: odds
        ? t('palette.versusHint', {
            win: formatPercent(odds.win, locale),
            loss: formatPercent(odds.loss, locale),
          })
        : undefined,
      run: act(() => actions.openCalculator({ dice: [a, b] })),
    });
  }

  const intent = parseIntent(query, valid);
  if (intent) {
    const parsed = app.parse(intent.notation);
    const pool = parsed.ok ? parsed.pool : undefined;
    const notation = pool ? formatPool(pool) : intent.notation;
    const cheap = pool !== undefined && cheapToPreview(pool);
    if (intent.kind === 'chance' && pool) {
      const question = {
        kind: 'sum' as const,
        comparison: intent.comparison,
        value: intent.value,
      };
      const reply = cheap ? answer(pool, question) : undefined;
      const sign = { atLeast: '≥', atMost: '≤', exactly: '=' }[
        intent.comparison
      ];
      commands.push({
        id: 'intent-chance',
        group: 'dice',
        icon: 'percent',
        pinned: true,
        label: t('palette.chance', {
          question: `${sign} ${intent.value}`,
          notation,
        }),
        hint:
          reply?.kind === 'answer'
            ? formatPercent(reply.probability, locale)
            : undefined,
        detail:
          reply?.kind === 'answer' ? (
            <MiniDistribution
              distribution={reply.distribution}
              highlighted={reply.inRange}
              className="h-5 w-full max-w-48"
            />
          ) : undefined,
        run: act(() => actions.openCalculator({ dice: [notation], question })),
      });
    }
    if (pool && diceCount(pool) > 0) {
      const sum = cheap ? sumDistribution(pool) : undefined;
      const summary =
        sum?.kind === 'sum' ? summarize(sum.distribution) : undefined;
      commands.push(
        {
          id: 'intent-roll',
          group: 'dice',
          icon: 'roll',
          pinned: true,
          label: t('palette.rollNotation', { notation }),
          hint: summary
            ? t('palette.average', { mean: formatNumber(summary.mean, locale) })
            : undefined,
          detail: cheap ? <PoolPreview pool={pool} /> : undefined,
          run: act(() => actions.rollOnRollPage(notation)),
        },
        {
          id: 'intent-quick',
          group: 'dice',
          icon: 'bolt',
          pinned: true,
          label: t('palette.quickRollNotation', { notation }),
          run: act(() => openQuickRoll({ notation, roll: true })),
        },
      );
      if (intent.kind === 'roll')
        commands.push({
          id: 'intent-calculator',
          group: 'dice',
          icon: 'calculator',
          pinned: true,
          label: t('palette.calculateNotation', { notation }),
          run: act(() => actions.openCalculator({ dice: [notation] })),
        });
      commands.push({
        id: 'intent-link',
        group: 'dice',
        icon: 'link',
        pinned: true,
        label: t('palette.copyNotation', { notation }),
        run: act(() => actions.copyPoolLink(notation)),
      });
    }
  }

  const current = app.settings.lastPool;
  const currentOk = app.parse(current);
  commands.push(
    ...(currentOk.ok && diceCount(currentOk.pool) > 0
      ? [
          {
            id: 'roll-current',
            group: 'actions' as const,
            icon: 'roll' as const,
            label: t('palette.rollNotation', { notation: current }),
            keywords: [...inEveryLanguage('roll.roll'), 'roll'],
            shortcut: 'roll' as const,
            run: act(() => actions.rollOnRollPage(current)),
          },
        ]
      : []),
    {
      id: 'quick-roll',
      group: 'actions',
      icon: 'bolt',
      label: t('palette.quickRoll'),
      keywords: inEveryLanguage('palette.quickRoll'),
      shortcut: 'quickRoll',
      run: act(() => openQuickRoll()),
    },
    ...(app.lastRoll
      ? [
          {
            id: 'remove-last',
            group: 'actions' as const,
            icon: 'undo' as const,
            label: t('palette.removeLastRoll'),
            keywords: [
              ...inEveryLanguage('palette.removeLastRoll'),
              'undo',
              'delete',
            ],
            shortcut: 'removeLastRoll' as const,
            run: act(() => actions.removeLastRoll()),
          },
        ]
      : []),
    {
      id: 'new-session',
      group: 'actions',
      icon: 'plus',
      label: t('session.new'),
      keywords: inEveryLanguage('session.new'),
      shortcut: 'newSession',
      run: act(() => actions.newSession()),
    },
    {
      id: 'copy-link',
      group: 'actions',
      icon: 'link',
      label: t('palette.copyLink'),
      keywords: [...inEveryLanguage('palette.copyLink'), 'share', 'url'],
      hint: current,
      shortcut: 'copyLink',
      run: act(() => actions.copyPoolLink()),
    },
    {
      id: 'shortcuts',
      group: 'actions',
      icon: 'keyboard',
      label: t('shortcuts.title'),
      keywords: [...inEveryLanguage('shortcuts.title'), 'keys', 'hotkeys'],
      shortcut: 'help',
      run: act(() => openShortcuts()),
    },
    {
      id: 'export-json',
      group: 'actions',
      icon: 'download',
      label: t('palette.exportJson'),
      keywords: [
        ...inEveryLanguage('palette.exportJson'),
        'backup',
        'download',
      ],
      run: act(() => actions.exportData('json')),
    },
    {
      id: 'export-csv',
      group: 'actions',
      icon: 'download',
      label: t('palette.exportCsv'),
      keywords: [
        ...inEveryLanguage('palette.exportCsv'),
        'spreadsheet',
        'excel',
      ],
      run: act(() => actions.exportData('csv')),
    },
  );

  if (features.favourites)
    for (const pool of app.savedPools)
      commands.push({
        id: `favourite-${pool.id}`,
        group: 'favourites',
        icon: 'star',
        label: t('palette.rollFavourite', { name: pool.name }),
        keywords: [pool.notation, ...inEveryLanguage('builder.favourites')],
        hint: pool.notation,
        run: act(() => actions.rollOnRollPage(pool.notation)),
      });

  if (features.diceWorkshop)
    for (const die of app.namedDice.filter((d) => !d.jailed)) {
      const notation = `1{${die.name}}`;
      commands.push({
        id: `named-${die.id}`,
        group: 'namedDice',
        icon: 'dice',
        label: t('palette.rollNotation', { notation: die.name }),
        keywords: [notation],
        hint: notation,
        run: act(() => actions.rollOnRollPage(notation)),
      });
    }

  const plays = app.sessions
    .filter((session) => session.kind === 'play')
    .reverse();
  for (const session of plays) {
    const isCurrent = session.id === app.session?.id;
    commands.push({
      id: `session-${session.id}`,
      group: 'sessions',
      icon: 'session',
      label: isCurrent
        ? t('palette.openSession', { name: session.name })
        : t('palette.switchSession', { name: session.name }),
      keywords: inEveryLanguage('nav.session'),
      hint: isCurrent
        ? t('palette.current')
        : new Date(session.createdAt).toLocaleDateString(locale),
      run: act(() => {
        if (!isCurrent) app.selectSession(session.id);
        actions.go('/session/');
      }),
    });
  }

  const page = (
    id: string,
    href: string,
    label: string,
    icon: PowerIconName,
    keys: TranslationKey[],
    feature?: Feature,
  ) => {
    if (feature && !features[feature]) return;
    commands.push({
      id: `page-${id}`,
      group: 'pages',
      icon,
      label,
      keywords: keys.flatMap(inEveryLanguage),
      run: act(() => actions.go(href)),
    });
  };
  page('roll', '/', t('nav.roll'), 'roll', ['nav.roll', 'roll.title']);
  page('session', '/session/', t('nav.session'), 'session', ['nav.session']);
  page('calculator', '/calculator/', t('nav.calculator'), 'calculator', [
    'nav.calculator',
  ]);
  page(
    'until',
    '/calculator/#until',
    t('common.labelled', {
      label: t('nav.calculator'),
      value: t('calculator.tab.until'),
    }),
    'calculator',
    ['calculator.tab.until'],
  );
  page(
    'reverse',
    '/calculator/#reverse',
    t('common.labelled', {
      label: t('nav.calculator'),
      value: t('calculator.tab.reverse'),
    }),
    'calculator',
    ['calculator.tab.reverse'],
  );
  page('dice', '/dice/', t('nav.dice'), 'dice', ['nav.dice'], 'diceWorkshop');
  page('learn', '/learn/', t('nav.learn'), 'learn', ['nav.learn'], 'learn');
  page(
    'stats',
    '/stats/',
    t('stats.title'),
    'session',
    ['stats.title'],
    'stats',
  );
  page(
    'trophies',
    '/trophies/',
    t('trophies.title'),
    'session',
    ['trophies.title'],
    'trophies',
  );
  page(
    'table',
    '/table/',
    t('table.title'),
    'roll',
    ['table.title'],
    'tableMode',
  );
  page('share', '/share/', t('share.title'), 'globe', ['share.title'], 'share');
  page(
    'pick',
    '/pick/',
    t('pick.title'),
    'session',
    ['pick.title', 'features.startPlayer.label'],
    'startPlayer',
  );
  page(
    'timer',
    '/timer/',
    t('timer.title'),
    'session',
    ['timer.title', 'features.turnTimer.label'],
    'turnTimer',
  );
  page('settings', '/settings/', t('nav.settings'), 'settings', [
    'nav.settings',
  ]);
  page(
    'features',
    '/settings/#features',
    t('common.labelled', {
      label: t('nav.settings'),
      value: t('features.title'),
    }),
    'settings',
    ['features.title'],
  );
  page('help', '/help/', t('nav.help'), 'help', ['nav.help']);
  page('privacy', '/privacy/', t('privacy.title'), 'help', ['privacy.title']);

  for (const theme of THEME_PREFERENCES)
    commands.push({
      id: `theme-${theme}`,
      group: 'settings',
      icon: theme === 'light' ? 'sun' : theme === 'dark' ? 'moon' : 'system',
      label: t('palette.theme', { theme: t(`theme.${theme}`) }),
      keywords: [
        ...inEveryLanguage('settings.theme'),
        ...inEveryLanguage(`theme.${theme}`),
        'appearance',
      ],
      hint: preference === theme ? t('palette.current') : undefined,
      run: act(() => setThemePreference(theme)),
    });
  for (const other of LANGUAGES)
    commands.push({
      id: `language-${other}`,
      group: 'settings',
      icon: 'globe',
      label: t('palette.language', { language: nativeName(other) }),
      keywords: [...inEveryLanguage('settings.language'), other],
      hint: language === other ? t('palette.current') : undefined,
      run: act(() => setLanguage(other)),
    });

  const toggle = (
    id: string,
    name: string,
    on: boolean,
    set: (on: boolean) => void,
    keys: TranslationKey[],
  ) =>
    commands.push({
      id: `toggle-${id}`,
      group: 'settings',
      icon: 'toggle',
      label: t(on ? 'palette.turnOff' : 'palette.turnOn', { setting: name }),
      keywords: [name, ...keys.flatMap(inEveryLanguage)],
      hint: t(on ? 'palette.on' : 'palette.off'),
      run: act(() => set(!on)),
    });
  const settings = app.settings;
  toggle(
    'sound',
    t('settings.sound'),
    settings.sound,
    (sound) => app.updateSettings({ sound }),
    ['settings.sound'],
  );
  toggle(
    'vibration',
    t('settings.vibration'),
    settings.vibration,
    (vibration) => app.updateSettings({ vibration }),
    ['settings.vibration'],
  );
  toggle(
    'fallacy',
    t('settings.fallacy'),
    settings.fallacyHint,
    (fallacyHint) => app.updateSettings({ fallacyHint }),
    ['settings.fallacy'],
  );
  for (const feature of FEATURES)
    toggle(
      `feature-${feature}`,
      t(`features.${feature}.label`),
      features[feature],
      (on) => app.setFeature(feature, on),
      [`features.${feature}.label`, 'features.title'],
    );

  return commands;
}
