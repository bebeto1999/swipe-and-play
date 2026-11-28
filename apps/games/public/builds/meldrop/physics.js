/* Minimal 2D circle physics for Meldrop (no dependencies). */
(function (global) {
  'use strict';
  var GRAVITY = 1500;      // units / s^2
  var SUBSTEPS = 6;
  var ITER = 3;
  var REST = 0.12;         // restitution
  var MAX_SPEED = 1400;

  function World(bounds) {
    this.b = bounds;       // {l, r, b}
    this.bodies = [];
    this.nextId = 1;
    this.impacts = [];     // {x, y, speed} collected per step for juice/sound
  }

  World.prototype.add = function (tier, x, y, r) {
    var body = {
      id: this.nextId++, tier: tier, x: x, y: y, vx: 0, vy: 0, r: r, m: r * r,
      age: 0, sq: 0, ang: 0, spawn: 0, dead: false, wa: 0, wt: 9, wang: 1.5708
    };
    this.bodies.push(body);
    return body;
  };

  World.prototype.step = function (dt) {
    var B = this.bodies, n = B.length, b = this.b, i, j, s;
    var h = dt / SUBSTEPS;
    for (i = 0; i < n; i++) { B[i].age += dt; B[i].spawn = Math.min(1, B[i].spawn + dt / 0.26); B[i].wt += dt; }
    for (s = 0; s < SUBSTEPS; s++) {
      for (i = 0; i < n; i++) {
        var p = B[i];
        p.vy += GRAVITY * h;
        var damp = 1 - 0.8 * h;
        p.vx *= damp; p.vy *= damp;
        var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (sp > MAX_SPEED) { p.vx *= MAX_SPEED / sp; p.vy *= MAX_SPEED / sp; }
        p.x += p.vx * h; p.y += p.vy * h;
      }
      for (var it = 0; it < ITER; it++) {
        for (i = 0; i < n; i++) {
          var a = B[i];
          // walls
          if (a.x < b.l + a.r) { a.x = b.l + a.r; if (a.vx < 0) { if (a.vx < -160) this._impact(a, -a.vx, 0); a.vx = -a.vx * REST; } }
          else if (a.x > b.r - a.r) { a.x = b.r - a.r; if (a.vx > 0) { if (a.vx > 160) this._impact(a, a.vx, 0); a.vx = -a.vx * REST; } }
          if (a.y > b.b - a.r) {
            a.y = b.b - a.r;
            if (a.vy > 0) {
              if (a.vy > 160) this._impact(a, a.vy, Math.PI / 2);
              a.vy = a.vy > 60 ? -a.vy * REST : 0;
            }
            a.vx *= (1 - 7 * h);
          }
          for (j = i + 1; j < n; j++) {
            var c = B[j];
            var dx = c.x - a.x, dy = c.y - a.y, rr = a.r + c.r;
            var d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr) continue;
            var d = Math.sqrt(d2) || 0.0001;
            var nx = dx / d, ny = dy / d, ov = rr - d;
            var wsum = a.m + c.m;
            var ca = (c.m / wsum) * ov * 0.9, cc = (a.m / wsum) * ov * 0.9;
            a.x -= nx * ca; a.y -= ny * ca; c.x += nx * cc; c.y += ny * cc;
            var rvx = c.vx - a.vx, rvy = c.vy - a.vy;
            var vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              var inv = 1 / a.m + 1 / c.m;
              var jn = -(1 + REST) * vn / inv;
              a.vx -= jn * nx / a.m; a.vy -= jn * ny / a.m;
              c.vx += jn * nx / c.m; c.vy += jn * ny / c.m;
              if (-vn > 140 && it === 0) { var ang = Math.atan2(ny, nx); this._impact(a, -vn, ang); this._impact(c, -vn, ang); }
              // tangential friction
              var tx = -ny, ty = nx;
              var vt = rvx * tx + rvy * ty;
              var jt = -vt / inv * 0.12;
              a.vx -= jt * tx / a.m; a.vy -= jt * ty / a.m;
              c.vx += jt * tx / c.m; c.vy += jt * ty / c.m;
            }
          }
        }
      }
    }
    for (i = 0; i < n; i++) {
      var q = B[i];
      q.ang += (q.vx / q.r) * dt * 0.6;
      if (Math.abs(q.vx) < 3 && Math.abs(q.vy) < 3) { q.vx *= 0.9; q.vy *= 0.9; }
    }
  };

  World.prototype._impact = function (body, speed, ang) {
    var amp = Math.min(0.24, speed / 2600);
    var cur = body.wa * Math.exp(-5.5 * body.wt);
    if (amp > cur) { body.wa = amp; body.wt = 0; body.wang = ang == null ? 1.5708 : ang; }
    this.impacts.push({ x: body.x, y: body.y, speed: speed, tier: body.tier });
  };

  global.MeldropPhysics = { World: World };
})(window);
