// Season tab: the free pass track, daily and weekly quests, the streak, feats and the collection.
import { CASES, ITEM, RARITIES, Rarity } from '../meta/items';
import { FEATS, PASS_TIERS, PASS_TIER_XP, STREAK_REWARDS, buyFreeze, claimCollection, claimPass, claimStreak, collectionProgress, passReward, passTier, FREEZE_COIN_PRICE } from '../meta/progress';
import { sfx } from '../audio/sfx';
import type { App } from './app';
import { h, toast } from './dom';
import { questRow } from './home';
import { bar, icon, rarityBadge, svgIcon } from './widgets';
import { IconName } from './icons';

const FEAT_ICONS: Record<string, IconName> = {
  first: 'g_surfer', gold1: 'g_laurel', spd2: 'g_crest', spd3: 'g_fin', raw: 'g_turtle', clean3: 'g_storm',
  world0: 'g_palm', world1: 'g_jelly', world2: 'g_lighthouse', open10: 'g_chest', open50: 'g_octo',
  tsunami: 'g_wave', golden: 'g_shell', streak7: 'g_sun', runs100: 'g_van',
};

export function seasonScreen(app: App, body: HTMLElement) {
  const s = app.save;
  const sc = app.view.showcase;
  sc.setTint(0x2a1f5c, 0xffc933);
  sc.hide(); // just the backdrop here

  // pass
  const tier = passTier(s);
  const into = s.pass.xp - tier * PASS_TIER_XP;
  const track = h('div', { class: 'pass' });
  for (let t = 1; t <= PASS_TIERS; t++) {
    const r = passReward(t);
    const got = s.pass.claimed.includes(t);
    const ready = t <= tier && !got;
    const label = r.kind === 'coins' ? `${r.amount}` : r.kind === 'key' ? 'Key' : r.kind === 'case' ? 'Case' : ITEM.get(r.itemId!)?.name ?? 'Item';
    const ic = r.kind === 'coins' ? icon('coin') : r.kind === 'key' ? icon('key') : r.kind === 'case' ? icon('case') : icon('sparkle');
    track.append(
      h(
        'button',
        {
          class: `tier ${ready ? 'ready' : ''} ${got ? 'got' : ''} ${t > tier ? 'locked' : ''}`,
          style: r.kind === 'item' ? { boxShadow: `inset 0 -4px 0 ${RARITIES[ITEM.get(r.itemId!)?.rarity ?? 2].color}` } : {},
          onclick: () => {
            if (!ready) return;
            const rr = claimPass(s, t, Date.now());
            if (rr) {
              sfx.reward();
              toast(rr.kind === 'item' ? `Unlocked ${ITEM.get(rr.itemId!)?.name}` : rr.kind === 'case' ? `+1 ${app.caseName(rr.caseId!)}` : rr.kind === 'key' ? '+1 key' : `+${rr.amount} coins`);
              app.commit();
              app.refresh();
            }
          },
        },
        h('div', { class: 'n' }, `Tier ${t}`),
        h('div', { class: 'ic' }, ic),
        h('div', { class: 'lb' }, got ? icon('check') : label),
      ),
    );
  }
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Season One pass', h('span', { class: 'grow' }), h('span', { class: 'num', style: { color: 'var(--gold)' } }, `Tier ${tier}/${PASS_TIERS}`)),
      tier < PASS_TIERS ? h('div', { class: 'row' }, h('div', { class: 'grow' }, bar(into / PASS_TIER_XP, 'gold')), h('span', { class: 'dim num', style: { fontSize: '12px' } }, `${into}/${PASS_TIER_XP} XP`)) : h('div', { class: 'dim' }, 'Pass complete. Nice riding.'),
      h('div', { class: 'dim', style: { fontSize: '12px', margin: '6px 0 4px' } }, 'Free for everyone. Every XP you earn fills it.'),
      track,
    ),
  );
  // scroll the track to the first claimable/next tier
  setTimeout(() => {
    const first = track.querySelector('.tier.ready') ?? track.children[Math.max(0, tier - 1)];
    if (first) track.scrollLeft = (first as HTMLElement).offsetLeft - 16;
  }, 0);

  // quests
  body.append(
    h('div', { class: 'card' }, h('h3', null, 'Daily quests'), h('div', { class: 'list' }, s.daily.quests.map((q) => questRow(app, q))), h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '6px' } }, s.daily.allClaimed ? 'All claimed today. +1 key earned.' : 'Claim all three for a bonus key. New quests at midnight.')),
    h('div', { class: 'card' }, h('h3', null, 'Weekly quests'), h('div', { class: 'list' }, s.weekly.quests.map((q) => questRow(app, q))), h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '6px' } }, s.weekly.allClaimed ? 'All claimed this week.' : 'Claim all three for 2 keys and a case.')),
  );

  // streak
  const st = s.streak;
  const cal = h('div', { class: 'cal' });
  const base = Math.floor(Math.max(0, st.count - 1) / 7) * 7;
  for (let i = 1; i <= 7; i++) {
    const day = base + i;
    cal.append(h('div', { class: `${day <= st.count ? 'on' : ''} ${STREAK_REWARDS.some((r) => r.day === day) ? 'rw' : ''}` }, String(day)));
  }
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Streak', h('span', { class: 'grow' }), h('span', { class: 'streak' }, icon('flame'), `${st.count} day${st.count === 1 ? '' : 's'}`)),
      cal,
      h('div', { class: 'dim', style: { fontSize: '12px', margin: '8px 0' } }, `Finish a run each day. A freeze covers a missed day automatically (you get one every 7 days, hold up to 2). Best: ${st.best}.`),
      h(
        'div',
        { class: 'row sp' },
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } }, icon('freeze'), h('b', null, `${st.freezes}/2`), ' freezes'),
        h('button', { class: 'btn small', disabled: st.freezes >= 2 || s.coins < FREEZE_COIN_PRICE, onclick: () => { if (buyFreeze(s)) { sfx.reward(); app.commit(); app.refresh(); } } }, icon('coin'), `${FREEZE_COIN_PRICE}`),
      ),
      h('div', { class: 'sep' }),
      h(
        'div',
        { class: 'list' },
        STREAK_REWARDS.map((r) => {
          const got = st.claimed.includes(r.day);
          const ready = st.count >= r.day && !got;
          return h(
            'div',
            { class: 'li' },
            h('div', { class: 'grow' }, h('b', null, `Day ${r.day}`), h('div', { class: 'dim', style: { fontSize: '12px' } }, [r.keys ? `${r.keys} key${r.keys > 1 ? 's' : ''}` : '', r.cases ? `${r.cases} case${r.cases > 1 ? 's' : ''}` : '', `${r.coins} coins`].filter(Boolean).join(' · '))),
            got ? h('span', { class: 'tag' }, 'Claimed') : ready ? h('button', { class: 'btn gold small', onclick: () => { if (claimStreak(s, r.day)) { sfx.reward(); toast(`Day ${r.day} reward claimed`); app.commit(); app.refresh(); } } }, 'Claim') : h('span', { class: 'dim num' }, `${Math.min(st.count, r.day)}/${r.day}`),
          );
        }),
      ),
    ),
  );

  // feats
  const done = FEATS.filter((f) => s.feats[f.id]).length;
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Feats', h('span', { class: 'grow' }), h('span', { class: 'num' }, `${done}/${FEATS.length}`)),
      h('div', { class: 'list' }, FEATS.map((f) => h('div', { class: `feat ${s.feats[f.id] ? 'done' : ''}` }, h('div', { class: 'ic', html: svgIcon(FEAT_ICONS[f.id] ?? 'g_star') }), h('div', { class: 'grow' }, h('b', null, f.name), h('div', { class: 'dim', style: { fontSize: '12px' } }, f.text)), h('span', { class: 'dim disp', style: { fontSize: '16px', display: 'inline-flex', alignItems: 'center', gap: '3px' } }, `${f.keys}`, icon('key'))))),
    ),
  );

  // collection book
  body.append(
    h(
      'div',
      { class: 'card' },
      h('h3', null, 'Collection'),
      CASES.map((c) => {
        const p = collectionProgress(s, c.id);
        return h(
          'div',
          { style: { marginBottom: '12px' } },
          h('div', { class: 'row sp' }, h('b', null, c.name), h('span', { class: 'dim num' }, `${p.owned}/${p.total}`)),
          h('div', { style: { margin: '6px 0' } }, bar(p.owned / Math.max(1, p.total))),
          h(
            'div',
            { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } },
            p.byRarity.map(([o, t], r) => {
              if (!t) return null;
              const key = `col:${c.id}:${r}`;
              const claimed = !!s.feats[key];
              const ready = o >= t && !claimed;
              return h(
                'button',
                {
                  class: `chip ${ready ? 'on' : ''}`,
                  style: { display: 'inline-flex', alignItems: 'center', gap: '5px' },
                  onclick: () => {
                    if (ready && claimCollection(s, c.id, r as Rarity)) {
                      sfx.reward();
                      toast(`${RARITIES[r].name} set complete: +${1 + r} key${r ? 's' : ''}`);
                      app.commit();
                      app.refresh();
                    }
                  },
                },
                rarityBadge(r, false),
                claimed ? icon('check') : `${o}/${t}`,
              );
            }),
          ),
        );
      }),
      h('div', { class: 'dim', style: { fontSize: '12px' } }, 'Complete a rarity row in a case to claim keys and coins.'),
    ),
  );
}
