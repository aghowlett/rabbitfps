(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const WORLD_W = 2400;
  const WORLD_H = 2400;
  const FIXED_DT = 1 / 60;
  const FOV = Math.PI / 2.8;

  const state = {
    mode: "menu",
    t: 0,
    score: 0,
    rabbitsShot: 0,
    lastShotAt: -10,
    player: {
      x: WORLD_W * 0.5,
      y: WORLD_H * 0.5,
      z: 56,
      angle: 0,
      vx: 0,
      vy: 0,
      speed: 260
    },
    rabbits: [],
    boss: null,
    carrots: [],
    trees: [],
    bulletsInFlight: [],
    popBursts: [],
    muzzleFlash: 0,
    playerHealth: 1,
    keys: new Set()
  };

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function worldOccupied(x, y, radius) {
    if (x < radius || y < radius || x > WORLD_W - radius || y > WORLD_H - radius) return true;
    for (const t of state.trees) {
      const dx = x - t.x;
      const dy = y - t.y;
      const r = radius + t.r;
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }

  function spawnPark() {
    state.trees = [];
    for (let i = 0; i < 52; i++) {
      let placed = false;
      for (let k = 0; k < 40 && !placed; k++) {
        const x = rand(100, WORLD_W - 100);
        const y = rand(100, WORLD_H - 100);
        const inStartLane = x > state.player.x + 120 && x < state.player.x + 700 && Math.abs(y - state.player.y) < 170;
        if (inStartLane) continue;
        if (!worldOccupied(x, y, 45)) {
          state.trees.push({ x, y, r: rand(20, 34), h: rand(110, 160) });
          placed = true;
        }
      }
    }
  }

  function spawnRabbits() {
    state.rabbits = [];
    const anchorDistance = 300;
    const anchor = {
      x: state.player.x + Math.cos(state.player.angle) * anchorDistance,
      y: state.player.y + Math.sin(state.player.angle) * anchorDistance
    };
    state.trees = state.trees.filter((t) => {
      const dx = t.x - anchor.x;
      const dy = t.y - anchor.y;
      return dx * dx + dy * dy > 120 * 120;
    });
    state.rabbits.push({
      id: 1,
      x: anchor.x,
      y: anchor.y,
      r: 18,
      hp: 1,
      dir: rand(0, Math.PI * 2),
      speed: 52,
      alive: true
    });
    for (let i = state.rabbits.length; i < 16; i++) {
      let placed = false;
      for (let k = 0; k < 60 && !placed; k++) {
        const x = rand(80, WORLD_W - 80);
        const y = rand(80, WORLD_H - 80);
        if (!worldOccupied(x, y, 20)) {
          state.rabbits.push({
            id: i + 1,
            x,
            y,
            r: 18,
            hp: 1,
            dir: rand(0, Math.PI * 2),
            speed: rand(45, 90),
            alive: true
          });
          placed = true;
        }
      }
    }
  }

  function resetGame() {
    state.score = 0;
    state.rabbitsShot = 0;
    state.lastShotAt = -10;
    state.t = 0;
    state.playerHealth = 1;
    state.player.x = WORLD_W * 0.5;
    state.player.y = WORLD_H * 0.5;
    state.player.angle = 0;
    state.player.vx = 0;
    state.player.vy = 0;
    state.boss = null;
    state.carrots = [];
    state.bulletsInFlight = [];
    state.popBursts = [];
    state.muzzleFlash = 0;
    spawnPark();
    spawnRabbits();
  }

  function drawMenu() {
    ctx.fillStyle = "#92d6ff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#6bb36b";
    ctx.fillRect(0, canvas.height * 0.5, canvas.width, canvas.height * 0.5);

    ctx.fillStyle = "#1e2a1e";
    ctx.textAlign = "center";
    ctx.font = "bold 48px Trebuchet MS";
    ctx.fillText("Park Rabbit FPS", canvas.width / 2, canvas.height * 0.27);

    ctx.font = "24px Trebuchet MS";
    ctx.fillText("WASD move   Mouse aim/look   Click/Space shoot", canvas.width / 2, canvas.height * 0.43);
    ctx.fillText("Tag all rabbits, then defeat the Boss Rabbit", canvas.width / 2, canvas.height * 0.57);
    ctx.fillText("F fullscreen   Esc exits fullscreen", canvas.width / 2, canvas.height * 0.64);
    ctx.fillText("Press Enter to start", canvas.width / 2, canvas.height * 0.74);
  }

  function toCameraSpace(x, y) {
    const dx = x - state.player.x;
    const dy = y - state.player.y;
    const ca = Math.cos(state.player.angle);
    const sa = Math.sin(state.player.angle);
    return {
      cx: dx * (-sa) + dy * ca,
      cz: dx * ca + dy * sa
    };
  }

  function project(cx, cz, worldZ = 0) {
    if (cz <= 1) return null;
    const fl = (canvas.width / 2) / Math.tan(FOV / 2);
    const sx = canvas.width / 2 + (cx * fl) / cz;
    const horizon = canvas.height * 0.5;
    const sy = horizon - ((worldZ - state.player.z) * fl) / cz;
    return { sx, sy, scale: fl / cz, z: cz };
  }

  function drawWorld() {
    const horizon = canvas.height * 0.5;
    ctx.fillStyle = "#8bd0ff";
    ctx.fillRect(0, 0, canvas.width, horizon);
    ctx.fillStyle = "#5ea85e";
    ctx.fillRect(0, horizon, canvas.width, canvas.height - horizon);

    for (let i = 0; i < 20; i++) {
      const y = horizon + i * ((canvas.height - horizon) / 20);
      ctx.strokeStyle = i % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)";
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    const sprites = [];
    for (const tree of state.trees) {
      const c = toCameraSpace(tree.x, tree.y);
      const trunk = project(c.cx, c.cz, 0);
      if (!trunk) continue;
      sprites.push({
        z: trunk.z,
        draw: () => {
          const trunkW = tree.r * trunk.scale * 0.9;
          const trunkH = tree.h * trunk.scale;
          ctx.fillStyle = "#7b4f2c";
          ctx.fillRect(trunk.sx - trunkW / 2, trunk.sy - trunkH, trunkW, trunkH);
          ctx.beginPath();
          ctx.fillStyle = "#3f8f3f";
          ctx.arc(trunk.sx, trunk.sy - trunkH, tree.r * trunk.scale * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    for (const rabbit of state.rabbits) {
      if (!rabbit.alive) continue;
      const c = toCameraSpace(rabbit.x, rabbit.y);
      const p = project(c.cx, c.cz, 0);
      if (!p) continue;
      sprites.push({
        z: p.z,
        draw: () => {
          const base = rabbit.r * p.scale * 2.5;
          const hop = Math.abs(Math.sin(state.t * 8 + rabbit.id)) * 10 * p.scale;
          const y = p.sy - base * 0.8 - hop;
          ctx.fillStyle = "#f0f0f0";
          ctx.beginPath();
          ctx.ellipse(p.sx, y, base * 0.62, base * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(p.sx - base * 0.2, y - base * 0.55, base * 0.14, base * 0.35, 0, 0, Math.PI * 2);
          ctx.ellipse(p.sx + base * 0.2, y - base * 0.55, base * 0.14, base * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#cc3333";
          ctx.fillRect(p.sx - 2, y - 3, 4, 4);
        }
      });
    }

    if (state.boss && state.boss.alive) {
      const boss = state.boss;
      const c = toCameraSpace(boss.x, boss.y);
      const p = project(c.cx, c.cz, 0);
      if (p) {
        sprites.push({
          z: p.z,
          draw: () => {
            const base = boss.r * p.scale * 2.7;
            const y = p.sy - base * 0.9;
            ctx.fillStyle = "#f2f2f2";
            ctx.beginPath();
            ctx.ellipse(p.sx, y, base * 0.82, base * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(p.sx - base * 0.25, y - base * 0.75, base * 0.18, base * 0.6, 0, 0, Math.PI * 2);
            ctx.ellipse(p.sx + base * 0.25, y - base * 0.75, base * 0.18, base * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#d9275f";
            ctx.fillRect(p.sx - 4, y - 5, 8, 8);

            const barW = base * 1.4;
            const barH = Math.max(6, base * 0.08);
            const hpRatio = clamp(boss.hp / boss.maxHp, 0, 1);
            ctx.fillStyle = "rgba(0,0,0,0.4)";
            ctx.fillRect(p.sx - barW / 2, y - base * 1.3, barW, barH);
            ctx.fillStyle = "#ff5f88";
            ctx.fillRect(p.sx - barW / 2, y - base * 1.3, barW * hpRatio, barH);
          }
        });
      }
    }

    for (const carrot of state.carrots) {
      const c = toCameraSpace(carrot.x, carrot.y);
      const p = project(c.cx, c.cz, carrot.z);
      if (!p) continue;
      sprites.push({
        z: p.z,
        draw: () => {
          const r = Math.max(4, carrot.r * p.scale * 2.4);
          ctx.fillStyle = "#f48b18";
          ctx.beginPath();
          ctx.ellipse(p.sx, p.sy, r, r * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#58b54f";
          ctx.fillRect(p.sx - r * 0.15, p.sy - r * 0.95, r * 0.3, r * 0.5);
        }
      });
    }

    sprites.sort((a, b) => b.z - a.z);
    for (const s of sprites) s.draw();

    for (const pop of state.popBursts) {
      const c = toCameraSpace(pop.x, pop.y);
      const p = project(c.cx, c.cz, 0);
      if (!p) continue;
      const k = pop.age / pop.life;
      const base = Math.max(8, 60 * p.scale);
      const r1 = base * (0.4 + k * 1.6);
      const r2 = base * (0.2 + k * 1.1);
      const alpha = Math.max(0, 1 - k);

      ctx.lineWidth = Math.max(1, 3 * p.scale);
      ctx.strokeStyle = `rgba(255, 120, 180, ${0.95 * alpha})`;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy - base * 0.5, r1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 70, 140, ${0.95 * alpha})`;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy - base * 0.5, r2, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < pop.bits.length; i++) {
        const bit = pop.bits[i];
        const bx = p.sx + bit.dx * k * base * 2.4;
        const by = p.sy - base * 0.5 + bit.dy * k * base * 2.4;
        ctx.fillStyle = `rgba(255, 210, 235, ${0.95 * alpha})`;
        ctx.beginPath();
        ctx.arc(bx, by, Math.max(1, base * 0.08), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = `${Math.max(14, Math.round(base * 0.5))}px Trebuchet MS`;
      ctx.textAlign = "center";
      ctx.fillStyle = `rgba(255, 40, 120, ${alpha})`;
      ctx.fillText("POP!", p.sx, p.sy - base * 1.35);
    }

    for (const bullet of state.bulletsInFlight) {
      const c = toCameraSpace(bullet.x, bullet.y);
      const p = project(c.cx, c.cz, 0);
      if (!p) continue;
      const alpha = Math.max(0, 1 - bullet.age / bullet.life);
      const wobble = Math.sin((bullet.age / bullet.life) * Math.PI) * 8;
      ctx.strokeStyle = `rgba(255, 255, 120, ${0.95 * alpha})`;
      ctx.lineWidth = 2 + alpha * 2;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2, canvas.height / 2 + wobble);
      ctx.lineTo(p.sx, p.sy);
      ctx.stroke();

      ctx.fillStyle = `rgba(255, 255, 180, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 3 + 5 * alpha, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.muzzleFlash > 0) {
      const k = state.muzzleFlash;
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const r = 18 + 36 * k;
      ctx.fillStyle = `rgba(255, 240, 150, ${0.45 * k})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawHud() {
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(12, 12, 310, 116);
    ctx.fillStyle = "#ffffff";
    ctx.font = "18px Trebuchet MS";
    ctx.textAlign = "left";
    ctx.fillText(`Score: ${state.score}`, 22, 40);
    ctx.fillText(`Rabbits: ${state.rabbits.filter((r) => r.alive).length}`, 22, 63);
    ctx.fillText(`Shots: ${state.rabbitsShot}`, 22, 86);
    ctx.fillText(`Health: ${state.playerHealth}`, 22, 109);
    if (state.boss && state.boss.alive) {
      ctx.fillStyle = "#ffcfda";
      ctx.fillText(`Boss HP: ${state.boss.hp}/${state.boss.maxHp}`, 160, 109);
      ctx.fillStyle = "#ffffff";
    }

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();
  }

  function spawnPop(x, y) {
    const bits = [];
    for (let i = 0; i < 10; i++) {
      const a = rand(0, Math.PI * 2);
      bits.push({ dx: Math.cos(a), dy: Math.sin(a) });
    }
    state.popBursts.push({
      x,
      y,
      age: 0,
      life: 2.0,
      bits
    });
  }

  function shoot() {
    if (state.mode !== "playing") return;
    const cooldown = 0.15;
    if (state.t - state.lastShotAt < cooldown) return;
    state.lastShotAt = state.t;

    let best = null;
    const maxRange = 1200;
    const considerTarget = (type, entity, dist, diff, cone) => {
      if (Math.abs(diff) > cone) return;
      const score = Math.abs(diff) * 2.2 + dist / maxRange;
      if (!best || score < best.score) best = { type, entity, dist, score };
    };
    for (const rabbit of state.rabbits) {
      if (!rabbit.alive) continue;
      const dx = rabbit.x - state.player.x;
      const dy = rabbit.y - state.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1 || dist > maxRange) continue;
      const targetAngle = Math.atan2(dy, dx);
      const diff = Math.atan2(Math.sin(targetAngle - state.player.angle), Math.cos(targetAngle - state.player.angle));
      const cone = 0.07 + rabbit.r / Math.max(dist, 1);
      considerTarget("rabbit", rabbit, dist, diff, cone);
    }
    if (state.boss && state.boss.alive) {
      const dx = state.boss.x - state.player.x;
      const dy = state.boss.y - state.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist <= maxRange) {
        const targetAngle = Math.atan2(dy, dx);
        const diff = Math.atan2(Math.sin(targetAngle - state.player.angle), Math.cos(targetAngle - state.player.angle));
        const cone = 0.05 + state.boss.r / Math.max(dist, 1);
        considerTarget("boss", state.boss, dist, diff, cone);
      }
    }
    for (const carrot of state.carrots) {
      const dx = carrot.x - state.player.x;
      const dy = carrot.y - state.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1 || dist > maxRange) continue;
      const targetAngle = Math.atan2(dy, dx);
      const diff = Math.atan2(Math.sin(targetAngle - state.player.angle), Math.cos(targetAngle - state.player.angle));
      const cone = 0.05 + carrot.r / Math.max(dist, 1);
      considerTarget("carrot", carrot, dist, diff, cone);
    }

    const bulletEndX = best ? best.entity.x : state.player.x + Math.cos(state.player.angle) * maxRange;
    const bulletEndY = best ? best.entity.y : state.player.y + Math.sin(state.player.angle) * maxRange;
    state.bulletsInFlight.push({
      x: bulletEndX,
      y: bulletEndY,
      age: 0,
      life: 2.0
    });
    state.muzzleFlash = 1;

    if (best) {
      if (best.type === "carrot") {
        spawnPop(best.entity.x, best.entity.y);
        state.carrots = state.carrots.filter((c) => c !== best.entity);
        state.score += 25;
        return;
      }

      best.entity.hp -= 1;
      if (best.entity.hp <= 0) {
        spawnPop(best.entity.x, best.entity.y);
        if (best.type === "boss") {
          best.entity.alive = false;
          state.score += 2000;
          state.mode = "won";
        } else {
          best.entity.alive = false;
          state.score += 100;
          state.rabbitsShot += 1;
        }
      }
    }
  }

  function handleMovement(dt) {
    const p = state.player;
    const forward = (state.keys.has("w") ? 1 : 0) - (state.keys.has("s") ? 1 : 0);
    const strafe = (state.keys.has("d") ? 1 : 0) - (state.keys.has("a") ? 1 : 0);

    let mvx = 0;
    let mvy = 0;
    if (forward || strafe) {
      const len = Math.hypot(forward, strafe) || 1;
      const f = forward / len;
      const s = strafe / len;
      mvx = (Math.cos(p.angle) * f + Math.cos(p.angle + Math.PI / 2) * s) * p.speed;
      mvy = (Math.sin(p.angle) * f + Math.sin(p.angle + Math.PI / 2) * s) * p.speed;
    }
    p.vx = mvx;
    p.vy = mvy;

    const nx = p.x + p.vx * dt;
    const ny = p.y + p.vy * dt;
    if (!worldOccupied(nx, p.y, 25)) p.x = nx;
    if (!worldOccupied(p.x, ny, 25)) p.y = ny;
    p.x = clamp(p.x, 25, WORLD_W - 25);
    p.y = clamp(p.y, 25, WORLD_H - 25);
  }

  function updateRabbits(dt) {
    for (const r of state.rabbits) {
      if (!r.alive) continue;
      if (Math.random() < 0.015) r.dir += rand(-0.9, 0.9);
      const nx = r.x + Math.cos(r.dir) * r.speed * dt;
      const ny = r.y + Math.sin(r.dir) * r.speed * dt;
      if (worldOccupied(nx, ny, r.r + 4)) {
        r.dir += Math.PI * 0.6 + rand(-0.7, 0.7);
      } else {
        r.x = nx;
        r.y = ny;
      }
    }
  }

  function spawnBossRabbit() {
    const dist = 820;
    const spawn = {
      x: clamp(state.player.x + Math.cos(state.player.angle) * dist, 120, WORLD_W - 120),
      y: clamp(state.player.y + Math.sin(state.player.angle) * dist, 120, WORLD_H - 120)
    };
    state.trees = state.trees.filter((t) => {
      const dx = t.x - spawn.x;
      const dy = t.y - spawn.y;
      return dx * dx + dy * dy > 180 * 180;
    });
    state.boss = {
      x: spawn.x,
      y: spawn.y,
      r: 56,
      hp: 14,
      maxHp: 14,
      alive: true,
      throwCooldown: 1.15,
      throwTimer: 0,
      driftAngle: rand(0, Math.PI * 2)
    };
  }

  function updateBossAndCarrots(dt) {
    const boss = state.boss;
    if (boss && boss.alive) {
      const toPlayerX = state.player.x - boss.x;
      const toPlayerY = state.player.y - boss.y;
      const dist = Math.hypot(toPlayerX, toPlayerY) || 1;
      const ideal = 760;
      const speed = 80;
      const toward = clamp((dist - ideal) / ideal, -1, 1);
      boss.driftAngle += dt * 0.9;
      const circleX = Math.cos(boss.driftAngle + Math.PI / 2);
      const circleY = Math.sin(boss.driftAngle + Math.PI / 2);
      const moveX = (toPlayerX / dist) * toward + circleX * 0.8;
      const moveY = (toPlayerY / dist) * toward + circleY * 0.8;
      const nx = clamp(boss.x + moveX * speed * dt, 80, WORLD_W - 80);
      const ny = clamp(boss.y + moveY * speed * dt, 80, WORLD_H - 80);
      if (!worldOccupied(nx, ny, boss.r)) {
        boss.x = nx;
        boss.y = ny;
      }

      boss.throwTimer += dt;
      if (boss.throwTimer >= boss.throwCooldown) {
        boss.throwTimer = 0;
        const sx = state.player.x - boss.x;
        const sy = state.player.y - boss.y;
        const d = Math.hypot(sx, sy) || 1;
        const speedShot = 360;
        state.carrots.push({
          x: boss.x,
          y: boss.y,
          z: 18,
          vx: (sx / d) * speedShot,
          vy: (sy / d) * speedShot,
          vz: 30,
          r: 9,
          age: 0,
          life: 4
        });
      }
    }

    for (const carrot of state.carrots) {
      carrot.age += dt;
      carrot.x += carrot.vx * dt;
      carrot.y += carrot.vy * dt;
      carrot.z += carrot.vz * dt;
      carrot.vz -= 48 * dt;
      if (carrot.z < 4) carrot.z = 4;
      const dx = carrot.x - state.player.x;
      const dy = carrot.y - state.player.y;
      if (dx * dx + dy * dy < 32 * 32) {
        state.playerHealth = 0;
        state.mode = "dead";
      }
    }
    state.carrots = state.carrots.filter((c) => c.age <= c.life && c.x >= -80 && c.y >= -80 && c.x <= WORLD_W + 80 && c.y <= WORLD_H + 80);
  }

  function update(dt) {
    if (state.mode !== "playing") return;
    state.t += dt;
    handleMovement(dt);
    updateRabbits(dt);
    if (!state.boss && state.rabbits.every((r) => !r.alive)) {
      spawnBossRabbit();
    }
    updateBossAndCarrots(dt);
    for (const bullet of state.bulletsInFlight) bullet.age += dt;
    state.bulletsInFlight = state.bulletsInFlight.filter((b) => b.age <= b.life);
    for (const pop of state.popBursts) pop.age += dt;
    state.popBursts = state.popBursts.filter((p) => p.age <= p.life);
    state.muzzleFlash = Math.max(0, state.muzzleFlash - dt * 0.6);
  }

  function drawWin() {
    drawWorld();
    drawHud();
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "bold 44px Trebuchet MS";
    ctx.fillText("Boss rabbit defeated!", canvas.width / 2, canvas.height * 0.42);
    ctx.font = "26px Trebuchet MS";
    ctx.fillText(`Final score: ${state.score}`, canvas.width / 2, canvas.height * 0.52);
    ctx.fillText("Press Enter to restart", canvas.width / 2, canvas.height * 0.61);
  }

  function drawDead() {
    drawWorld();
    drawHud();
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "bold 44px Trebuchet MS";
    ctx.fillText("You were hit by a carrot!", canvas.width / 2, canvas.height * 0.42);
    ctx.font = "26px Trebuchet MS";
    ctx.fillText("Press Enter to retry", canvas.width / 2, canvas.height * 0.55);
  }

  function render() {
    if (state.mode === "menu") drawMenu();
    else if (state.mode === "won") drawWin();
    else if (state.mode === "dead") drawDead();
    else {
      drawWorld();
      drawHud();
    }
  }

  function startGame() {
    resetGame();
    state.mode = "playing";
  }

  document.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    state.keys.add(key);
    if (key === "enter" && (state.mode === "menu" || state.mode === "won" || state.mode === "dead")) startGame();
    if (key === " ") shoot();
    if (key === "b" && state.mode === "playing") {
      for (const r of state.rabbits) r.alive = false;
      if (!state.boss) spawnBossRabbit();
    }
    if (key === "f") {
      if (document.fullscreenElement) document.exitFullscreen();
      else canvas.requestFullscreen().catch(() => {});
    }
  });

  document.addEventListener("keyup", (e) => {
    state.keys.delete(e.key.toLowerCase());
  });

  canvas.addEventListener("click", () => {
    if (state.mode === "menu") {
      startGame();
      return;
    }
    if (state.mode === "playing") {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
      shoot();
    }
  });

  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement === canvas && state.mode === "playing") {
      state.player.angle += e.movementX * 0.0022;
    }
  });

  function resize() {
    const ww = window.innerWidth;
    const wh = window.innerHeight;
    const target = 16 / 9;
    let w = ww;
    let h = Math.round(w / target);
    if (h > wh) {
      h = wh;
      w = Math.round(h * target);
    }
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }

  window.addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", resize);
  resize();

  let acc = 0;
  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    acc += dt;
    while (acc >= FIXED_DT) {
      update(FIXED_DT);
      acc -= FIXED_DT;
    }
    render();
    requestAnimationFrame(frame);
  }

  function renderGameToText() {
    const aliveRabbits = state.rabbits.filter((r) => r.alive).map((r) => ({
      id: r.id,
      x: Math.round(r.x),
      y: Math.round(r.y),
      r: r.r
    }));
    return JSON.stringify({
      coordinateSystem: "Top-down world coords, origin at top-left; +x right, +y down. Camera faces player.angle in radians.",
      mode: state.mode,
      player: {
        x: Math.round(state.player.x),
        y: Math.round(state.player.y),
        z: state.player.z,
        angle: Number(state.player.angle.toFixed(3)),
        vx: Number(state.player.vx.toFixed(2)),
        vy: Number(state.player.vy.toFixed(2))
      },
      rabbitsAlive: aliveRabbits.length,
      rabbits: aliveRabbits,
      boss: state.boss && state.boss.alive ? {
        x: Math.round(state.boss.x),
        y: Math.round(state.boss.y),
        r: state.boss.r,
        hp: state.boss.hp,
        maxHp: state.boss.maxHp
      } : null,
      carrots: state.carrots.map((c) => ({
        x: Math.round(c.x),
        y: Math.round(c.y),
        z: Number(c.z.toFixed(1))
      })),
      trees: state.trees.length,
      bulletsVisible: state.bulletsInFlight.length,
      popBurstsVisible: state.popBursts.length,
      muzzleFlash: Number(state.muzzleFlash.toFixed(2)),
      score: state.score,
      rabbitsShot: state.rabbitsShot,
      playerHealth: state.playerHealth,
      canShoot: state.t - state.lastShotAt >= 0.15,
      timeSeconds: Number(state.t.toFixed(2))
    });
  }

  window.render_game_to_text = renderGameToText;
  window.advanceTime = (ms) => {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i++) update(FIXED_DT);
    render();
  };

  resetGame();
  render();
  requestAnimationFrame(frame);
})();
