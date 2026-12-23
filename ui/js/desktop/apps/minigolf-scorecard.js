import { scoreTotal } from './minigolf-model.js';
import { colorValue, formatToPar, fillText } from './minigolf-shared.js';
import { holeStars } from './minigolf-menus.js';

// Players ordered by total strokes; equal totals share a place (1, 1, 3).
export function rankPlayers(players) {
    const ranked = players.map((player, index) => ({ index, player, total: scoreTotal(player) })).sort((a, b) => a.total - b.total || a.index - b.index);
    ranked.forEach((entry, position) => { entry.place = position && entry.total === ranked[position - 1].total ? ranked[position - 1].place : position + 1; });
    return ranked;
}

// Only finished holes count: completed scores plus the current hole once the player is done.
export function relativeToPar(player, round, courses) {
    const par = id => courses.find(course => course.id === id)?.par ?? 0;
    let diff = player.scores.reduce((sum, score, index) => sum + score - par(round.courseIds[index]), 0);
    if (player.done && !round.completed && round.holeIndex < round.courseIds.length) diff += player.strokes - par(round.courseIds[round.holeIndex]);
    return diff;
}

const grade = diff => diff <= -2 ? 'eagle' : diff === -1 ? 'birdie' : diff === 0 ? 'par' : diff === 1 ? 'bogey' : 'over';
const GRADES = ['ace', 'eagle', 'birdie', 'par', 'bogey', 'over'];

// One stroke is always an ace, whatever the par; otherwise the grade follows strokes against par.
export function holeGrade(strokes, par) { return strokes === 1 ? 'ace' : grade(strokes - par); }

// Banner and hero title of a grade; an over-par hole is just "sunk".
export function gradeTitle(name, tr) { return tr(name === 'ace' ? 'hole_in_one' : name === 'over' ? 'sunk' : name); }

// Holes that count towards the standing: completed scores plus the current hole once the player is done.
export function finishedHoles(player, round) {
    return player.scores.length + (player.done && !round.completed && round.holeIndex < round.courseIds.length ? 1 : 0);
}

// Scorecard table while a round runs; podium, single-player card or practice result once it ended.
export function createScorecard({ showPanel, tr, esc, icon = () => '', panel = null, reduced = () => false, trophy: slot = null }) {
    let countFrame = 0;
    const dot = player => `<i class="mg-dot" style="--mg-player:${esc(colorValue(player.color))}"></i>`;
    const button = (action, text, primary = false, symbol = '', after = false) => `<button ${primary ? 'class="mg-primary" ' : ''}data-action="${action}">${after || !symbol ? '' : icon(symbol)}<span>${esc(text)}</span>${after && symbol ? icon(symbol) : ''}</button>`;
    const toPar = (player, round, courses) => finishedHoles(player, round) ? esc(formatToPar(relativeToPar(player, round, courses), tr('par'))) : '–';
    const badge = on => on ? `<div class="mg-badge-row"><span class="mg-badge" data-new-best>${esc(tr('new_best'))}</span></div>` : '';
    const endButtons = (...extra) => `<div class="mg-panel-actions">${button('again', tr('play_again'), true, 'replay')}${extra.join('')}${button('menu', tr('menu'), false, 'home')}</div>`;
    const details = state => `<details class="mg-score-details"><summary>${esc(tr('scorecard'))}</summary>${table({ ...state, animate: false })}</details>`;
    const leaders = ({ round, courses }) => {
        const { players } = round;
        if (players.length < 2 || !players.every(player => finishedHoles(player, round) > 0)) return new Set();
        const diffs = players.map(player => relativeToPar(player, round, courses)), low = Math.min(...diffs);
        return diffs.every(diff => diff === low) ? new Set() : new Set(diffs.flatMap((diff, index) => diff === low ? [index] : []));
    };

    const starsIn = (player, round, courses) => player.scores.reduce((sum, score, index) => sum + holeStars(score, courses.find(course => course.id === round.courseIds[index])?.par), 0);
    const starRow = n => `<span class="mg-grade-stars" role="img" aria-label="${esc(fillText(tr('stars'), { n }))}">${[1, 2, 3].map(at => `<i${at <= n ? ' data-on' : ''} style="--mg-i:${at - 1}">${icon('star')}</i>`).join('')}</span>`;
    const count = value => `<b data-countup="${value}">${value}</b>`;
    // Result of the hole just played as one large medal; several players get one row each below it.
    function gradeHero(player, course, strokes) {
        const name = holeGrade(strokes, course.par), diff = strokes - course.par;
        return `<div class="mg-grade-hero" data-grade="${name}"><span class="mg-grade-medal" aria-hidden="true">${icon(name === 'ace' || name === 'eagle' || name === 'birdie' ? 'star' : name === 'par' ? 'check' : 'flag')}</span><strong class="mg-grade-name">${esc(gradeTitle(name, tr))}</strong>${starRow(holeStars(strokes, course.par))}<span class="mg-grade-sub">${esc(tr('strokes'))}: ${count(strokes)} · ${esc(tr('par'))} ${esc(course.par)}${diff ? ` · ${esc(formatToPar(diff, tr('par')))}` : ''}</span></div>`;
    }
    function gradeRows(players, course) {
        return `<ul class="mg-grade-rows">${players.map((player, index) => {
            const name = holeGrade(player.strokes, course.par);
            return `<li data-grade="${name}" style="--mg-i:${index}">${dot(player)}<span class="mg-result-name">${esc(player.name)}</span><strong class="mg-grade-chip">${esc(gradeTitle(name, tr))}</strong>${starRow(holeStars(player.strokes, course.par))}<b data-countup="${player.strokes}">${player.strokes}</b></li>`;
        }).join('')}</ul>`;
    }
    // Trophy area of the end screens: the SVG cup, replaced by the live 3D cup where that works.
    const trophy = () => `<div class="mg-trophy" data-trophy aria-hidden="true"><svg viewBox="0 0 120 120" focusable="false"><defs><linearGradient id="mg-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b8"/><stop offset=".45" stop-color="#ffcc47"/><stop offset="1" stop-color="#b7720f"/></linearGradient></defs><path fill="none" stroke="url(#mg-gold)" stroke-width="7" d="M36 26H18c0 20 10 30 24 31M84 26h18c0 20-10 30-24 31"/><path fill="url(#mg-gold)" d="M32 16h56v30c0 19-13 32-28 32S32 65 32 46zM54 76h12v14H54zM42 88h36l5 14H37z"/><path fill="#fff8d8" d="M60 29l5 10 11 1.6-8 7.8 1.9 11L60 54.2 50.1 59.4 52 48.4l-8-7.8L55 39z"/><path fill="#ffffff" opacity=".45" d="M39 21h8v27c0 8 2 14 6 19-9-4-14-12-14-22z"/></svg></div>`;
    // Numbers run up from zero once; the final value is already in the markup for reduced motion and tests.
    function countUp() {
        cancelAnimationFrame(countFrame);
        if (!panel || reduced() || typeof requestAnimationFrame !== 'function') return;
        const targets = [...panel.querySelectorAll('[data-countup]')].map(element => ({ element, value: Number(element.dataset.countup) }));
        if (!targets.length) return;
        let start = 0;
        const step = now => {
            start ||= now;
            const part = Math.min(1, (now - start) / 750), eased = 1 - (1 - part) ** 3;
            for (const { element, value } of targets) element.textContent = String(Math.round(value * eased));
            if (part < 1 && targets[0].element.isConnected) countFrame = requestAnimationFrame(step);
        };
        for (const { element } of targets) element.textContent = '0';
        countFrame = requestAnimationFrame(step);
    }

    function table({ round, courses, animate }, legend = false) {
        const terms = { eagle: tr('eagle'), birdie: tr('birdie'), par: tr('par'), bogey: tr('bogey'), over: tr('over') };
        const columns = round.courseIds.map((id, index) => courses.find(course => course.id === id) || { id, number: index + 1, par: 0 });
        const justFinished = round.completed ? columns.length - 1 : round.players.every(p => p.done) ? round.holeIndex : -1;
        const head = columns.map((course, index) => `<th scope="col"${index === round.holeIndex ? ' class="mg-current"' : ''} title="${esc(tr('course_' + course.number))}">${esc(course.number)}</th>`).join('');
        const ahead = leaders({ round, courses });
        const parRow = `<tr class="mg-par-row"><th scope="row">${esc(tr('par'))}</th>${columns.map((course, index) => `<td${index === round.holeIndex ? ' class="mg-current"' : ''}>${course.par}</td>`).join('')}<td>${columns.reduce((sum, course) => sum + course.par, 0)}</td><td></td></tr>`;
        const rows = round.players.map((player, row) => {
            const cells = columns.map((course, index) => {
                const played = index < player.scores.length, current = index === round.holeIndex && !round.completed;
                const value = played ? player.scores[index] : current && (player.done || player.strokes > 0) ? player.strokes : null;
                const here = index === round.holeIndex ? ' mg-current' : '';
                if (value === null) return `<td class="${here.trim()}">–</td>`;
                if (!played && !player.done) return `<td class="mg-running${here}">${value}</td>`;
                const name = grade(value - course.par);
                return `<td class="mg-grade-${name}${here}${index === justFinished ? ' mg-pop' : ''}" title="${esc(terms[name])}"><span class="mg-mark" data-mark="${name}">${value}</span></td>`;
            }).join('');
            const leader = ahead.has(row);
            return `<tr${leader ? ' data-leader' : ''} style="--mg-row:${row}"><th scope="row">${dot(player)}<span>${esc(player.name)}</span>${leader ? `<span class="mg-leader">${icon('trophy')}</span>` : ''}</th>${cells}<td class="mg-total mg-pop"><strong>${scoreTotal(player)}</strong></td><td class="mg-topar mg-pop">${toPar(player, round, courses)}</td></tr>`;
        }).join('');
        const key = legend ? `<ul class="mg-legend" aria-hidden="true">${['eagle', 'birdie', 'bogey', 'over'].map(name => `<li class="mg-grade-${name}"><span class="mg-mark" data-mark="${name}" aria-hidden="true"></span>${esc(terms[name])}</li>`).join('')}</ul>` : '';
        return `<div class="mg-score-scroll"><table class="mg-score-table" data-animate="${animate ? 'rows' : 'none'}"><thead><tr><th scope="col">${esc(tr('player_name'))}</th>${head}<th scope="col">${esc(tr('total'))}</th><th scope="col">${esc(tr('to_par'))}</th></tr>${parRow}</thead><tbody>${rows}</tbody></table></div>${key}`;
    }
    function progress(state, focus) {
        const { round, courses } = state, done = round.players.every(p => p.done);
        const current = courses.find(course => course.id === round.courseIds[round.holeIndex]);
        const title = done && current ? fillText(tr('hole_done'), { hole: current.number }) : tr('scorecard');
        const [only] = round.players;
        const hero = done && current ? (round.players.length === 1 ? gradeHero(only, current, only.strokes) : gradeRows(round.players, current)) : '';
        showPanel(`<h2 class="mg-score-title">${esc(title)}</h2>${hero}${table(state, true)}<div class="mg-panel-actions${done ? ' mg-next-row' : ''}">${done ? button('next-hole', tr('next_hole'), true, 'chevron', true) : button('close', tr('close'), true)}</div>`, 'scorecard', focus);
    }
    function podium(state, focus) {
        const { round, courses, newBest } = state, ranked = rankPlayers(round.players);
        const winners = ranked.filter(entry => entry.place === 1);
        const title = winners.length > 1 ? tr('tie') : fillText(tr('wins'), { name: winners[0].player.name });
        const stars = player => { const n = starsIn(player, round, courses), text = fillText(tr('stars_total'), { n, max: 3 * round.courseIds.length }); return `<span class="mg-step-stars" title="${esc(text)}" aria-label="${esc(text)}">${icon('star')}<span>${n}</span></span>`; };
        // Second place stands left, first in the middle, third right. Two players get only two
        // steps, centred as a pair (data-count), so no empty third column unbalances the podium.
        const steps = [[ranked[1], 'left'], [ranked[0], 'center'], [ranked[2], 'right']].filter(([entry]) => entry);
        const step = ([entry, slot]) => `<li class="mg-step" data-place="${entry.place}" data-slot="${slot}" style="--mg-player:${esc(colorValue(entry.player.color))}">${entry.place === 1 ? `<span class="mg-step-crown">${icon('trophy')}</span>` : ''}<span class="mg-step-ball mg-ball"></span><span class="mg-step-name">${esc(entry.player.name)}</span><span class="mg-step-total">${count(entry.total)}</span><span class="mg-step-par">${toPar(entry.player, round, courses)}</span>${stars(entry.player)}<span class="mg-step-block"><b class="mg-medal">${entry.place}</b></span></li>`;
        const rest = entry => `<p class="mg-podium-rest">${dot(entry.player)}<span>${esc(fillText(tr('place'), { n: entry.place }))}</span><strong>${esc(entry.player.name)}</strong><span>${entry.total} · ${toPar(entry.player, round, courses)}</span>${stars(entry.player)}</p>`;
        showPanel(`${trophy()}<h2 class="mg-winner">${esc(title)}</h2>${badge(newBest)}<ol class="mg-podium" data-count="${steps.length}">${steps.map(step).join('')}</ol>${ranked.slice(3).map(rest).join('')}${details(state)}${endButtons()}`, 'finished', focus);
    }
    function single(state, focus) {
        const { round, courses, best, newBest } = state, [player] = round.players;
        const counts = new Map();
        player.scores.forEach((score, index) => { const name = holeGrade(score, courses.find(course => course.id === round.courseIds[index])?.par ?? 0); counts.set(name, (counts.get(name) || 0) + 1); });
        const summary = `<ul class="mg-grade-summary">${GRADES.filter(name => counts.has(name)).map(name => `<li class="mg-grade-${name}">${esc(counts.get(name) + '× ' + tr(name === 'ace' ? 'hole_in_one' : name))}</li>`).join('')}</ul>`;
        const stars = starsIn(player, round, courses), max = 3 * round.courseIds.length;
        showPanel(`${trophy()}<h2 class="mg-winner">${esc(tr('finished'))}</h2><div class="mg-result-card" style="--mg-player:${esc(colorValue(player.color))}">${badge(newBest)}<span class="mg-result-total">${count(scoreTotal(player))}</span><span class="mg-result-label">${esc(tr('strokes'))}</span><span class="mg-result-par">${toPar(player, round, courses)}</span><span class="mg-result-stars">${icon('star')}<span>${esc(fillText(tr('stars_total'), { n: stars, max }))}</span></span><span class="mg-result-best">${icon('trophy')}<span>${esc(tr('best'))}: ${esc(best?.rounds?.[round.mode] ?? '–')}</span></span></div>${summary}${details(state)}${endButtons()}`, 'finished', focus);
    }
    function practice(state, focus) {
        const { round, courses, best, newBest } = state;
        const course = courses.find(item => item.id === round.courseIds[0]);
        const [only] = round.players;
        const hero = !course ? '' : round.players.length === 1 ? gradeHero(only, course, only.scores[0]) : gradeRows(round.players.map(player => ({ ...player, strokes: player.scores[0] })), course);
        const holeBest = `<p class="mg-result-best">${icon('trophy')}<span>${esc(tr('hole_best'))}: ${esc(best?.holes?.[round.courseIds[0]] ?? '–')}</span></p>`;
        showPanel(`<h2 class="mg-winner">${esc(tr('finished'))}</h2>${badge(newBest)}${hero}${holeBest}${endButtons(button('holes', tr('other_hole'), false, 'flag'))}`, 'finished', focus);
    }

    return {
        scorecard(state, focus) {
            (!state.round.completed ? progress : state.round.mode === 'practice' ? practice : state.round.players.length > 1 ? podium : single)(state, focus);
            slot?.mount(panel?.querySelector('[data-trophy]'), { reduced: reduced(), animate: !!state.animate, tier: state.tier });
            if (state.animate) countUp();
        },
        disposeScorecard() { cancelAnimationFrame(countFrame); }
    };
}
