# Cakrawala — Island Hopper

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/AdnanBoot/best-flight-game-2/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/AdnanBoot/best-flight-game-2/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Game terbang 3D (chase view, proyeksi perspektif di canvas 2D) di kepulauan Indonesia. Terbang pesawat prop bermesin tunggal merah-putih (PK-CKW) mengelilingi pulau-pulau, menembus ring di langit, lalu mendarat di landasan pulau — dengan bahan bakar, stall, dan cuaca senja sebagai lawan.

Dibuat untuk kompetisi [make.fun — Make the best flight game](https://make.fun/bounty/best-flight-game-20261220-1200).

## Cara main

Buka `game/index.html` di browser desktop, atau jalankan server lokal:

```sh
node serve.ts
# buka http://localhost:8080
```

- **W/S** — throttle naik/turun
- **Panah atas/bawah** — pitch, **panah kiri/kanan** — roll (mouse juga bisa untuk roll)
- **G** — gear, **F** — flaps, **B** — rem
- **1/2/3** — ganti misi, **R** — restart, **M** — mute, **P** — pause

## Misi

1. **Ring Run** — tembus 8 ring di langit, lalu pulang dan mendarat di home strip.
2. **Island Hop** — mendarat di tiga landasan pulau, lalu pulang untuk isi bahan bakar.
3. **Sunset Mail** — antar surat senja: 5 ring, lalu mendarat sebelum bahan bakar habis.

Setiap pendaratan mengisi ulang tangki. Terbang terlalu lambat bikin stall, terlalu cepat menghabiskan bahan bakar, dan mendarat di luar landasan berakhir di bukit atau di laut.

## Struktur

- `main.ts` — entrypoint: menyalin `game/` + `screenshots/` ke output dan menulis `dossier.json`.
- `game/index.html` — halaman game (statis, offline, tanpa dependensi jaringan).
- `game/src/` — satu file satu tugas: `config.js` (konstanta), `random.js` (RNG deterministik), `world.js` (pulau, ring, fisika), `render.js` (kamera + HUD), `input.js`, `audio.js` (suara synth WebAudio), `shots.js` (autopilot + staging screenshot), `main.js` (loop game).
- `vendor/makefun-game.ts` — library make.fun, tidak diubah.
- `screenshots/` — 4 frame dari game yang sebenarnya (cover: `1-play.jpg`).

## Lisensi

MIT — lihat [LICENSE](LICENSE).
