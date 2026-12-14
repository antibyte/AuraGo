/* The late show. Seats use the server's persona ID, never its position in a draw. */
(function (BY) {
    'use strict';
    const guests = [
        'servant',
        'neutral',
        'professional',
        'mistress',
        'thinker',
        'evil',
        'secretary',
        'psycho',
        'punk',
        'friend',
        'mcp',
        'terminator'
    ];
    const poses = ['guests-a', 'guests-b', 'guests-c'];
    const speaking = ['speaking-a', 'speaking-b', 'speaking-c'];
    // Feet, height, and direction of the four chairs in the stage painting.
    const marks = [
        { x: 220, y: 831, size: 474 },
        { x: 587, y: 720, size: 421 },
        { x: 949, y: 720, size: 421 },
        { x: 1316, y: 831, size: 474 }
    ];
    const colors = {
        neutral: '#ffde90',
        warm: '#ffae80',
        amused: '#ffda67',
        annoyed: '#ff7755',
        thoughtful: '#a5beff',
        excited: '#8ef6ca',
        skeptical: '#e3b1ff'
    };

    function focus(index) {
        const { x, y, size } = marks[index];
        return { x, y: y - 0.63 * size, zoom: 2.12 };
    }

    function camera({ scene, age }) {
        const seat = marks[scene.seat];
        if (!seat) return { x: 768, y: 512, zoom: 1.02 };
        const target = focus(scene.seat);
        if (scene.thinking) return { ...target, zoom: 1.47 };
        if (scene.summary) return { ...target, zoom: 1.72 };
        // Open a two-shot for replies, keeping the person speaking in frame.
        const partner = marks[scene.to];
        if (partner && age > 1.45) {
            const distance = Math.abs(seat.x - partner.x);
            return {
                x: (seat.x + partner.x) / 2,
                y: 481,
                zoom: Math.min(1.7, 1520 / (distance + 410))
            };
        }
        return target;
    }

    function background({ sprite }, x, y) {
        sprite('studio', 0, x, y, 1536, 1024);
    }

    function glow({ ctx, oval }, x, y, width, height, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(width, height);
        const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        light.addColorStop(0, color);
        light.addColorStop(1, color.slice(0, 7) + '00');
        oval(0, 0, 1, 1, light);
        ctx.restore();
    }

    function night(a) {
        const { t, oval, ctx } = a;
        for (let i = 0; i < 32; i++) {
            const x = 367 + ((i * 181) % 797);
            const y = 257 + ((i * 113) % 133) - 85 * Math.sin(((x - 367) / 797) * Math.PI);
            const bright = Math.max(0, Math.sin(t * 1.4 + i * 19));
            oval(x, y, 1.5 * bright, 2 * bright, '#fff0d9');
        }
        // A brief shooting star traverses the upper pane between the mullions.
        const travel = (t + 3) % 19;
        if (travel > 1 || !a.motion) return;
        const x = 646 + 204 * travel,
            y = 158 + 98 * travel;
        const tail = ctx.createLinearGradient(x - 84, y - 40, x, y);
        tail.addColorStop(0, '#d7eaff00');
        tail.addColorStop(1, '#fffade');
        ctx.globalAlpha = Math.sin(travel * Math.PI);
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(x - 84, y - 40);
        ctx.lineTo(x, y - 2);
        ctx.lineTo(x, y + 2);
        ctx.fill();
        glow(a, x, y, 13, 13, '#dbeaffdd');
        ctx.globalAlpha = 1;
    }

    function spotlight(a, index, level) {
        const { ctx } = a;
        const seat = marks[index];
        if (!seat || level <= 0) return;
        const lampX = seat.x < 768 ? 257 : 1277;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = level;
        const beam = ctx.createLinearGradient(lampX, 94, seat.x, seat.y);
        beam.addColorStop(0, '#ffde9048');
        beam.addColorStop(1, '#ffd27c06');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(lampX - 36, 90);
        ctx.lineTo(lampX + 36, 90);
        ctx.lineTo(seat.x + 242, seat.y);
        ctx.lineTo(seat.x - 242, seat.y);
        ctx.fill();
        glow(a, lampX, 90, 112, 107, '#ffc059cd');
        glow(a, seat.x, seat.y, 290, 76, '#ffb452ed');
        ctx.restore();
    }

    function coffee(a, x) {
        const { ctx, t } = a;
        ctx.save();
        ctx.translate(x, 743);
        const steam = ctx.createLinearGradient(0, 0, 0, -89);
        steam.addColorStop(0, '#fff3d4b0');
        steam.addColorStop(1, '#fff3d400');
        ctx.strokeStyle = steam;
        ctx.lineWidth = 3;
        for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(side * 5, 0);
            for (let i = 1; i <= 30; i++) {
                const b = Math.sin(i / 4 - t * 1.8 + side + x);
                ctx.lineTo(side * 5 + (b * i) / 2, -3 * i);
            }
            ctx.stroke();
        }
        ctx.restore();
    }

    function signal(a, seat) {
        const { ctx, scene, oval, t } = a;
        const color = colors[scene.mood] || colors.neutral;
        const thinking = scene.thinking;
        ctx.save();
        ctx.translate(seat.x, seat.y - seat.size - 46);
        ctx.fillStyle = '#211622f5';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-50, -24, 100, 48, 23);
        ctx.fill();
        ctx.stroke();
        if (thinking) {
            for (let i = -1; i <= 1; i++) oval(i * 19, -4 * Math.sin(t * 6 - i), 5, 5, color);
        } else {
            ctx.fillStyle = color;
            for (let i = -3; i <= 3; i++) {
                const h = 4 + (12 - 2 * Math.abs(i)) * (0.55 + 0.45 * Math.cos(12 * t + 2.2 * i));
                ctx.beginPath();
                ctx.roundRect(i * 10 - 3, -h, 6, h * 2, 3);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    function paint(a) {
        const { ctx, sprite, scene, prior, age, t } = a;
        background(a, 768, 1024);
        night(a);
        const mix = Math.min(1, age * 3);
        const active = marks[scene.seat];
        const from = prior?.seat;
        const lighting = (active ? mix : 0) + (marks[from] ? 1 - mix : 0);
        function guest(i) {
            const seat = marks[i];
            const index = guests.indexOf(scene.seats[i]?.persona);
            if (index < 0) return;
            const sheets = scene.seat === i && !scene.thinking ? speaking : poses;
            sprite(sheets[Math.floor(index / 4)], index % 4, seat.x, seat.y, seat.size, seat.size, 0, i > 1);
        }
        for (const i of [1, 2, 0, 3]) {
            const seat = marks[i];
            glow(a, seat.x, seat.y - 12, 244, 57, '#160818fc');
            guest(i);
        }
        // Darken the complete painting, then restore light on top of the
        // opaque guests. The skyline must never show through the listeners.
        if (lighting > 0) {
            ctx.fillStyle = 'rgba(17, 7, 29, ' + lighting * 0.36 + ')';
            ctx.fillRect(0, 0, 1536, 1024);
            spotlight(a, from, 1 - mix);
            spotlight(a, scene.seat, mix);
            for (const i of [1, 2, 0, 3]) {
                const light = (scene.seat === i ? mix : 0) + (from === i ? 1 - mix : 0);
                ctx.globalAlpha = Math.max(light, scene.to === i ? 0.62 : 0);
                if (ctx.globalAlpha > 0) guest(i);
            }
            ctx.globalAlpha = 1;
        }
        glow(a, 768, 863, 374, 73, '#150916e0');
        sprite('studio-table', 0, 768, 898, 656, 214);
        coffee(a, 601);
        coffee(a, 943);
        if (active) {
            signal(a, active);
            if (!scene.thinking) {
                glow(a, 762, 715, 57 + 13 * Math.cos(t * 9), 65, '#ffe49d67');
                glow(a, 768, 49, 140, 66, '#ffd77752');
            }
        }
    }

    BY.stuhkreisStage = { background, paint, camera, focus };
})(window.Beyond);
