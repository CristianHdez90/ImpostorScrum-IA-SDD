/*
 * Efectos de sonido originales, sintetizados con Web Audio (SPEC-FEAT-012).
 * Estilo de concurso de televisión: orquesta (cuerdas con vibrato, metales, timbales,
 * platillos), bajo electrónico pulsante y una sala estéreo con reverberación.
 * No se usa ninguna grabación ni melodía de terceros: los motivos son propios y todo
 * se genera en el navegador. El navegador solo permite sonar después de un gesto del
 * usuario; `unlock()` se llama en el primero.
 */
(function () {
  'use strict';

  var ctx = null;
  var bus = null; // entrada seca
  var wet = null; // envío a la sala
  var enabled = false;
  var tension = null;
  var STORAGE_KEY = 'juegos-agiles:sonido';

  /* ---------- Motor: ecualizador, limitador, sala estéreo ---------- */

  function impulse(c, seconds, decay, preDelay) {
    var length = Math.floor(c.sampleRate * seconds);
    var pre = Math.floor(c.sampleRate * preDelay);
    var buffer = c.createBuffer(2, length, c.sampleRate);
    for (var ch = 0; ch < 2; ch += 1) {
      var data = buffer.getChannelData(ch);
      for (var i = pre; i < length; i += 1) {
        var k = (i - pre) / (length - pre);
        // canales decorrelacionados y agudos que se apagan antes (sala realista)
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, decay) * (i % 2 ? 1 : 0.85 + 0.15 * (1 - k));
      }
    }
    return buffer;
  }

  function audio() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      var low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 120;
      low.gain.value = 4;
      var air = ctx.createBiquadFilter();
      air.type = 'highshelf';
      air.frequency.value = 7000;
      air.gain.value = 2;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 6;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.2;
      var out = ctx.createGain();
      out.gain.value = 0.85;
      low.connect(air);
      air.connect(comp);
      comp.connect(out);
      out.connect(ctx.destination);
      bus = ctx.createGain();
      bus.connect(low);
      var damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 5500;
      var reverb = ctx.createConvolver();
      reverb.buffer = impulse(ctx, 3.2, 2.8, 0.025);
      wet = ctx.createGain();
      wet.gain.value = 0.36;
      wet.connect(damp);
      damp.connect(reverb);
      reverb.connect(low);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    return ctx;
  }

  function at(start) { return ctx.currentTime + start; }

  /** Conecta una voz a la mezcla con posición estéreo y envío a la sala. */
  function route(node, send, pan) {
    var target = node;
    if (pan && ctx.createStereoPanner) {
      var p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      target = p;
    }
    target.connect(bus);
    var s = ctx.createGain();
    s.gain.value = send === undefined ? 1 : send;
    target.connect(s);
    s.connect(wet);
  }

  function envelope(gain, t0, peak, attack, hold, release) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    gain.gain.setValueAtTime(peak, t0 + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
    return t0 + attack + hold + release;
  }

  /** Vibrato: oscilador lento que modula la afinación (en cents) de varias voces. */
  function vibrato(t0, end, rate, depth, delay) {
    var lfo = ctx.createOscillator();
    var amount = ctx.createGain();
    lfo.frequency.value = rate;
    amount.gain.setValueAtTime(0, t0);
    amount.gain.linearRampToValueAtTime(depth, t0 + (delay || 0.3));
    lfo.connect(amount);
    lfo.start(t0);
    lfo.stop(end + 0.05);
    return amount;
  }

  /* ---------- Instrumentos ---------- */

  /** Sección de cuerdas: cinco sierras desafinadas por nota, vibrato y abertura de filtro. */
  function strings(freqs, start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var attack = o.attack || 0.35;
    var release = o.release || 0.9;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(o.cutoff || 900, t0);
    if (o.openTo) filter.frequency.exponentialRampToValueAtTime(o.openTo, t0 + duration);
    var gain = ctx.createGain();
    var end = envelope(gain, t0, o.gain || 0.05, attack, Math.max(0, duration - attack - release), release);
    var vib = vibrato(t0, end, 5.2, 9, 0.4);
    freqs.forEach(function (f, n) {
      [-11, -4, 0, 5, 12].forEach(function (cents, v) {
        var osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t0);
        if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(f * o.slideTo, t0 + duration);
        osc.detune.value = cents;
        vib.connect(osc.detune);
        var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (pan) {
          pan.pan.value = ((v - 2) / 2) * 0.6 + (n - (freqs.length - 1) / 2) * 0.1;
          osc.connect(pan);
          pan.connect(filter);
        } else {
          osc.connect(filter);
        }
        osc.start(t0);
        osc.stop(end + 0.05);
      });
    });
    filter.connect(gain);
    route(gain, 1.3);
  }

  /** Trémolo agudo de cuerdas (para los momentos de máxima tensión). */
  function tremolo(freqs, start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var gain = ctx.createGain();
    var end = envelope(gain, t0, o.gain || 0.02, 0.4, Math.max(0, duration - 0.8), 0.4);
    var trem = ctx.createGain();
    trem.gain.value = 0.5;
    var lfo = ctx.createOscillator();
    var depth = ctx.createGain();
    lfo.frequency.value = 13;
    depth.gain.value = 0.5;
    lfo.connect(depth);
    depth.connect(trem.gain);
    lfo.start(t0);
    lfo.stop(end + 0.05);
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2200;
    filter.Q.value = 0.6;
    freqs.forEach(function (f) {
      [-6, 6].forEach(function (c) {
        var osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.detune.value = c;
        osc.connect(filter);
        osc.start(t0);
        osc.stop(end + 0.05);
      });
    });
    filter.connect(trem);
    trem.connect(gain);
    route(gain, 1.2, o.pan || 0.25);
  }

  /** Metal: ataque con «soplido» (afinación que sube), filtro que se abre y vibrato tardío. */
  function brass(freq, start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(freq * 1.1, t0);
    filter.frequency.exponentialRampToValueAtTime(freq * (o.bright || 7), t0 + 0.07);
    filter.frequency.exponentialRampToValueAtTime(freq * 3, t0 + Math.max(0.1, duration));
    var gain = ctx.createGain();
    var end = envelope(gain, t0, o.gain || 0.07, 0.025, Math.max(0, duration - 0.25), 0.25);
    var vib = duration > 0.6 ? vibrato(t0, end, 5.5, 12, 0.45) : null;
    [-6, 0, 7].forEach(function (cents) {
      var osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.97, t0);
      osc.frequency.exponentialRampToValueAtTime(freq, t0 + 0.04);
      osc.detune.value = cents;
      if (vib) vib.connect(osc.detune);
      osc.connect(filter);
      osc.start(t0);
      osc.stop(end + 0.05);
    });
    filter.connect(gain);
    route(gain, 0.9, o.pan);
  }

  function brassChord(freqs, start, duration, opts) {
    var o = opts || {};
    freqs.forEach(function (f, i) {
      brass(f, start, duration, { gain: o.gain, bright: o.bright, pan: (i - (freqs.length - 1) / 2) * 0.35 });
    });
  }

  /** Timbal: dos modos de membrana con caída de tono, más el golpe de la maza. */
  function timpani(freq, start, opts) {
    var o = opts || {};
    var t0 = at(start);
    var g = o.gain || 0.45;
    [[1, 1], [1.5, 0.35], [1.98, 0.15]].forEach(function (mode) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * mode[0] * 1.35, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * mode[0], t0 + 0.07);
      var end = envelope(gain, t0, g * mode[1], 0.004, 0.02, (o.decay || 1.1) / mode[0]);
      osc.connect(gain);
      osc.start(t0);
      osc.stop(end + 0.05);
      route(gain, 0.6, o.pan || -0.2);
    });
    noiseHit(start, 0.08, { filter: 'lowpass', freq: 600, gain: g * 0.45, send: 0.4, pan: o.pan || -0.2 });
  }

  /** Golpe sub grave para los momentos de impacto. */
  function boom(start, opts) {
    var o = opts || {};
    var t0 = at(start);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t0);
    osc.frequency.exponentialRampToValueAtTime(36, t0 + 0.7);
    var end = envelope(gain, t0, o.gain || 0.7, 0.003, 0.06, o.decay || 1.5);
    osc.connect(gain);
    osc.start(t0);
    osc.stop(end + 0.05);
    route(gain, 0.5);
    noiseHit(start, 0.25, { filter: 'lowpass', freq: 220, gain: (o.gain || 0.7) * 0.6, send: 0.8 });
  }

  var noiseBuffer = null;
  function noiseSource(t0, duration) {
    if (!noiseBuffer) {
      var length = ctx.sampleRate * 2;
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    src.start(t0);
    src.stop(t0 + duration + 0.1);
    return src;
  }

  function noiseHit(start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var filter = ctx.createBiquadFilter();
    filter.type = o.filter || 'bandpass';
    filter.frequency.value = o.freq || 1000;
    var gain = ctx.createGain();
    envelope(gain, t0, o.gain || 0.2, 0.003, 0, duration);
    noiseSource(t0, duration).connect(filter);
    filter.connect(gain);
    route(gain, o.send === undefined ? 0.6 : o.send, o.pan);
  }

  /** Platillo: crescendo (swell) o golpe con cola larga; mezcla de ruido y parciales metálicos. */
  function cymbal(start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 5500;
    var gain = ctx.createGain();
    var peak = o.gain || 0.14;
    if (o.swell) {
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + duration);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration + 0.06);
    } else {
      envelope(gain, t0, peak, 0.002, 0.05, duration);
    }
    noiseSource(t0, duration + 0.1).connect(filter);
    [3150, 4480, 5970, 7430].forEach(function (f) {
      var osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = f;
      var g = ctx.createGain();
      g.gain.value = 0.08;
      osc.connect(g);
      g.connect(filter);
      osc.start(t0);
      osc.stop(t0 + duration + 0.1);
    });
    filter.connect(gain);
    route(gain, 1, o.pan === undefined ? 0.3 : o.pan);
  }

  /** Campana o celesta: parciales inarmónicos que se apagan. */
  function bell(freq, start, opts) {
    var o = opts || {};
    [[1, 1], [2.01, 0.5], [3.02, 0.3], [4.17, 0.15]].forEach(function (p) {
      var t0 = at(start);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * p[0];
      var end = envelope(gain, t0, (o.gain || 0.08) * p[1], 0.002, 0, (o.decay || 1.4) / Math.sqrt(p[0]));
      osc.connect(gain);
      osc.start(t0);
      osc.stop(end + 0.05);
      route(gain, 1.1, o.pan === undefined ? 0.15 : o.pan);
    });
  }

  /** Bajo electrónico pulsante (corcheas con filtro), típico de los concursos modernos. */
  function synthBass(freq, start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(o.cutoff || 900, t0);
    filter.frequency.exponentialRampToValueAtTime(140, t0 + duration);
    var gain = ctx.createGain();
    var end = envelope(gain, t0, o.gain || 0.08, 0.005, 0.02, duration);
    [0, -12].forEach(function (oct) {
      var osc = ctx.createOscillator();
      osc.type = oct ? 'sine' : 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = oct * 100;
      osc.connect(filter);
      osc.start(t0);
      osc.stop(end + 0.05);
    });
    filter.connect(gain);
    route(gain, 0.25);
  }

  /** Subida de ruido filtrado (riser) para anticipar un momento. */
  function riser(start, duration, opts) {
    var o = opts || {};
    var t0 = at(start);
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(300, t0);
    filter.frequency.exponentialRampToValueAtTime(o.to || 6000, t0 + duration);
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(o.gain || 0.18, t0 + duration);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration + 0.05);
    noiseSource(t0, duration).connect(filter);
    filter.connect(gain);
    route(gain, 1);
  }

  /* ---------- Notas (re menor: tonalidad oscura y dramática) ---------- */

  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  var D1 = hz(26), D2 = hz(38), A2 = hz(45), Bb2 = hz(46), D3 = hz(50), E3 = hz(52), F3 = hz(53),
    Fs3 = hz(54), G3 = hz(55), A3 = hz(57), Bb3 = hz(58), C4 = hz(60), Cs4 = hz(61), D4 = hz(62), E4 = hz(64),
    F4 = hz(65), Fs4 = hz(66), G4 = hz(67), Gs4 = hz(68), A4 = hz(69), Bb4 = hz(70), B4 = hz(71), C5 = hz(72),
    D5 = hz(74), E5 = hz(76), F5 = hz(77), Fs5 = hz(78), A5 = hz(81), D6 = hz(86), Fs6 = hz(90);

  /* ---------- Biblioteca de efectos ---------- */

  var library = {
    /** Alguien entra a la sala: celesta doble. */
    welcome: function () {
      bell(A4, 0, { gain: 0.16, decay: 0.9, pan: -0.2 });
      bell(D5, 0.13, { gain: 0.18, decay: 1.4, pan: 0.2 });
    },

    /** Sorteo: redoble que acelera, cuerdas y bajo que suben, platillo y subida final. */
    suspense: function () {
      var t = 0;
      var gap = 0.2;
      var n = 0;
      while (t < 4.2) {
        timpani(n % 2 ? A2 : D3, t, { gain: 0.12 + (t / 4.2) * 0.28, decay: 0.25, pan: n % 2 ? -0.3 : 0.1 });
        t += gap;
        gap = Math.max(0.05, gap * 0.92);
        n += 1;
      }
      strings([D3, A3, D4], 0, 4.5, { gain: 0.03, cutoff: 350, openTo: 2600, slideTo: 1.06, attack: 1.4, release: 0.35 });
      for (var b = 0; b < 16; b += 1) synthBass(D2, b * 0.26, 0.2, { gain: 0.04 + b * 0.004, cutoff: 500 + b * 90 });
      cymbal(2.6, 1.8, { swell: true, gain: 0.12 });
      riser(1.8, 2.6, { gain: 0.08 });
    },

    /** Presentación del concursante: golpe, fanfarria de metales y acorde con platillo. */
    jingle: function () {
      boom(0, { gain: 0.55 });
      timpani(D3, 0, { gain: 0.55 });
      brassChord([D4, F4, A4], 0.02, 0.3, { gain: 0.05 });
      brassChord([F4, A4, C5], 0.36, 0.2, { gain: 0.05 });
      brassChord([G4, Bb4, D5], 0.58, 0.2, { gain: 0.05 });
      timpani(A2, 0.8, { gain: 0.45 });
      brassChord([A3, Cs4 * 2, E5, A4], 0.82, 1.5, { gain: 0.055, bright: 9 });
      cymbal(0.82, 2.4, { gain: 0.14 });
      strings([A2, E3, A3, Cs4], 0.82, 2, { gain: 0.04, cutoff: 1800 });
      bell(A5, 0.85, { gain: 0.06, decay: 2 });
    },

    /** Nueva pregunta: subida, impacto grave, cuerdas que crecen y celesta. */
    question: function () {
      riser(0, 0.45, { gain: 0.1, to: 4000 });
      boom(0.45, { gain: 0.6, decay: 1.8 });
      timpani(D3, 0.45, { gain: 0.4 });
      strings([D3, F3, A3, D4], 0.45, 2.4, { gain: 0.04, cutoff: 450, openTo: 2000, attack: 0.5, release: 1.3 });
      synthBass(D2, 0.45, 0.5, { gain: 0.1, cutoff: 1200 });
      bell(D5, 0.5, { gain: 0.07, decay: 2.2, pan: -0.3 });
      bell(A5, 0.7, { gain: 0.05, decay: 2.2, pan: 0.3 });
    },

    /** Quedan 10 segundos: dos golpes de metal disonantes. */
    warn: function () {
      brassChord([E4, Bb4], 0, 0.16, { gain: 0.055 });
      brassChord([E4, Bb4, E5], 0.22, 0.35, { gain: 0.06 });
      timpani(A2, 0.22, { gain: 0.35, decay: 0.6 });
    },

    /** Cada uno de los últimos 5 segundos: tic metálico y pulso grave. */
    urgent: function () {
      noiseHit(0, 0.04, { filter: 'highpass', freq: 6000, gain: 0.3, send: 0.2, pan: 0.2 });
      bell(A5, 0, { gain: 0.12, decay: 0.25 });
      timpani(D3, 0, { gain: 0.55, decay: 0.35 });
      synthBass(D2, 0, 0.25, { gain: 0.08, cutoff: 700 });
    },

    /** Comodín: barrido brillante y acorde suspendido. */
    lifeline: function () {
      riser(0, 0.55, { gain: 0.1 });
      cymbal(0, 0.6, { swell: true, gain: 0.14 });
      [D5, F5, A5, D6].forEach(function (f, i) { bell(f, 0.55 + i * 0.06, { gain: 0.1, decay: 1, pan: -0.4 + i * 0.27 }); });
      strings([G3, C4, D4], 0.55, 1.6, { gain: 0.045, cutoff: 1500 });
    },

    /**
     * Respuesta bloqueada: golpe seco y redoble contenido mientras se espera la revelación
     * (dura lo mismo que la pausa visual de suspenso, ~1,6 s).
     */
    lock: function () {
      boom(0, { gain: 0.45, decay: 0.8 });
      brassChord([D4, Gs4], 0, 0.22, { gain: 0.05 });
      for (var i = 0; i < 18; i += 1) timpani(i % 2 ? A2 : D3, 0.25 + i * 0.075, { gain: 0.08 + i * 0.012, decay: 0.18 });
      strings([D3, Gs4 / 2, D4], 0.2, 1.5, { gain: 0.035, cutoff: 500, openTo: 2200, attack: 0.9, release: 0.25 });
      riser(0.4, 1.2, { gain: 0.1 });
    },

    /** Respuesta correcta: golpe, fanfarria mayor que asciende, platillo y celesta. */
    correct: function () {
      boom(0, { gain: 0.5 });
      timpani(D3, 0, { gain: 0.5 });
      brassChord([D4, Fs4, A4], 0, 0.17, { gain: 0.05 });
      brassChord([E4, Gs4, B4], 0.19, 0.17, { gain: 0.05 });
      timpani(A2, 0.38, { gain: 0.45 });
      brassChord([D4, Fs4, A4, D5], 0.38, 1.6, { gain: 0.06, bright: 10 });
      strings([D3, Fs3, A3, D4, Fs4], 0.38, 2.1, { gain: 0.04, cutoff: 2800 });
      cymbal(0.38, 2.4, { gain: 0.16 });
      [D5, Fs5, A5, D6, Fs6].forEach(function (f, i) { bell(f, 0.42 + i * 0.055, { gain: 0.04, decay: 1.4, pan: -0.5 + i * 0.25 }); });
    },

    /** Respuesta incorrecta: golpe, metales disonantes que caen y cuerdas que se hunden. */
    wrong: function () {
      boom(0, { gain: 0.75, decay: 2.2 });
      timpani(D3, 0, { gain: 0.55, decay: 1.8 });
      brassChord([F4, B4], 0, 0.45, { gain: 0.05 });
      brassChord([E4, Bb4], 0.45, 0.45, { gain: 0.05 });
      brassChord([D4, Gs4], 0.9, 1.5, { gain: 0.055, bright: 3 });
      timpani(A2, 0.9, { gain: 0.4, decay: 1.4 });
      strings([D2, A2, D3], 0.85, 2.6, { gain: 0.055, cutoff: 650, slideTo: 0.92, release: 1.5 });
      synthBass(D1 * 2, 0.9, 1.8, { gain: 0.1, cutoff: 400 });
    },

    /** Fin del juego: redoble, fanfarria propia y gran acorde final. */
    finale: function () {
      for (var i = 0; i < 14; i += 1) timpani(i % 2 ? A2 : D3, i * 0.07, { gain: 0.1 + i * 0.016, decay: 0.2 });
      cymbal(0, 1, { swell: true, gain: 0.12 });
      riser(0.2, 0.8, { gain: 0.08 });
      boom(1, { gain: 0.6 });
      var line = [[D4, 1.0, 0.3], [A4, 1.3, 0.3], [D5, 1.6, 0.5], [C5, 2.1, 0.25], [Bb4, 2.35, 0.25], [A4, 2.6, 0.25], [Bb4, 2.85, 0.5]];
      line.forEach(function (s) { brass(s[0], s[1], s[2], { gain: 0.06, pan: -0.15 }); brass(s[0] / 2, s[1], s[2], { gain: 0.04, pan: 0.15 }); });
      strings([D3, A3, D4], 1.0, 1.6, { gain: 0.03, cutoff: 1600 });
      strings([G3, Bb3, D4], 2.6, 0.9, { gain: 0.035, cutoff: 1800 });
      timpani(A2, 3.2, { gain: 0.4, decay: 0.3 });
      timpani(A2, 3.3, { gain: 0.45, decay: 0.3 });
      boom(3.4, { gain: 0.65 });
      timpani(D3, 3.4, { gain: 0.6, decay: 2 });
      brassChord([D4, Fs4, A4, D5], 3.4, 2.8, { gain: 0.06, bright: 10 });
      strings([D2, A2, D3, Fs3, A3, D4], 3.4, 3.2, { gain: 0.045, cutoff: 3200 });
      cymbal(3.4, 3.2, { gain: 0.18 });
      [D5, Fs5, A5, D6, Fs6].forEach(function (f, j) { bell(f, 3.45 + j * 0.08, { gain: 0.045, decay: 2.2, pan: -0.5 + j * 0.25 }); });
    },
  };

  /* ---------- Música de tensión durante la pregunta ---------- */

  /**
   * Bajo pulsante en corcheas, colchón de cuerdas en re menor y latido de timbal.
   * `level` (0 a 1) indica lo avanzada que va la escalera: más alto = más agudo, más
   * rápido, filtro más abierto y, al final, trémolo agudo de cuerdas.
   */
  function startTension(level) {
    stopTension();
    if (!enabled || !audio()) return;
    var lv = Math.max(0, Math.min(1, Number(level) || 0));
    var step = 0;
    var pads = [[D3, F3, A3], [Bb2, D3, F3], [G3 / 2, Bb2, D3], [A2, Cs4 / 2, E3]];
    var roots = [D2, Bb2 / 2, G3 / 4, A2 / 2];
    var lift = Math.pow(2, Math.round(lv * 3) / 12); // sube hasta 3 semitonos al final de la escalera
    var schedule = function () {
      if (!tension) return;
      var beat = Math.floor(step / 2);
      var heat = Math.min(1, beat / 40 + lv * 0.45);
      var eighth = Math.max(210, 450 - lv * 120 - beat * 4) / 1000;
      var bar = Math.floor(step / 8);
      var root = roots[bar % roots.length] * lift;
      // bajo: corcheas con acento en el tiempo fuerte
      synthBass(step % 8 === 0 ? root : root * (step % 2 ? 2 : 1), 0, eighth * 0.9, { gain: (step % 2 ? 0.035 : 0.06) + heat * 0.03, cutoff: 350 + heat * 1100 });
      if (step % 8 === 0) {
        strings(pads[bar % pads.length].map(function (f) { return f * lift; }), 0, eighth * 8 + 1.1,
          { gain: 0.02 + heat * 0.02, cutoff: 450 + heat * 1000, attack: 0.35, release: 1.1 });
        if (heat > 0.65) tremolo([D5 * lift, A5 * lift], 0, eighth * 8 + 0.2, { gain: 0.008 + (heat - 0.65) * 0.03 });
      }
      if (step % 2 === 0) {
        timpani(D3 * lift, 0, { gain: 0.14 + heat * 0.14, decay: 0.3 });
        if (step % 4 === 2) timpani(D3 * lift, eighth * 0.45, { gain: 0.07 + heat * 0.08, decay: 0.25 });
      }
      if (heat > 0.45 && step % 2 === 1) noiseHit(0, 0.035, { filter: 'highpass', freq: 8000, gain: 0.03 + heat * 0.05, send: 0.25, pan: 0.35 });
      step += 1;
      tension = setTimeout(schedule, eighth * 1000);
    };
    tension = setTimeout(schedule, 60);
  }

  function stopTension() {
    if (tension) clearTimeout(tension);
    tension = null;
  }

  /* ---------- Preferencia ---------- */

  function readPreference() {
    try { var v = window.localStorage.getItem(STORAGE_KEY); return v === null ? null : v === '1'; } catch (e) { return null; }
  }

  function setEnabled(value, remember) {
    enabled = Boolean(value);
    if (!enabled) stopTension();
    if (remember) { try { window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0'); } catch (e) { /* sin almacenamiento */ } }
    if (enabled) audio();
  }

  window.GameSounds = {
    /** Duración de la pausa de suspenso antes de revelar la respuesta (ms). */
    REVEAL_DELAY_MS: 1600,
    play: function (name) {
      if (!enabled || !library[name] || !audio()) return;
      try { library[name](); } catch (e) { /* el sonido nunca debe romper el juego */ }
    },
    startTension: startTension,
    stopTension: stopTension,
    setEnabled: setEnabled,
    isEnabled: function () { return enabled; },
    preference: readPreference,
    unlock: function () { if (enabled) audio(); },
  };
})();
