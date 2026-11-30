# SkyWing AI — O‘ng Qo‘l Harakati Bilan Qushni Boshqarish O‘yini

**SkyWing AI** — bu **HTML5 Canvas**, **CSS3**, **JavaScript** va **MediaPipe Hands** sun'iy intellekt texnologiyasi asosida yaratilgan interaktiv veb-o‘yin. Foydalanuvchi veb-kamera qarshisida **o‘ng qo‘lini** yuqoriga va pastga harakatlantirish orqali ekrandagi qushni real vaqt rejimida boshqaradi va to‘siqlardan olib o‘tadi.

## Asosiy Imkoniyatlar
- **Faqat O‘ng Qo‘lni Aniqlash:** MediaPipe Hands yordamida foydalanuvchining o‘ng qo‘li ajratib olinadi va kaft markazi bo‘yicha silliq kuzatiladi.
- **Xavfsiz Pauza Rejimi (Safe State):** O‘yin vaqtida qo‘l kamera doirasidan chiqib ketsa, qush to‘siqqa urilib ketmasligi uchun o‘yin avtomatik pauza holatiga o‘tadi va qo‘l qayta ko‘ringanda davom etadi.
- **Jonli Kamera Oynasi (PiP):** Ekranning pastki qismida foydalanuvchi o‘zini va qo‘l skeleti chizmalarini real vaqt rejimida ko‘rib turadi.
- **To‘liq Responsive Dizayn:** Kompyuter, noutbuk, planshet, Android va iPhone ekranlariga moslashgan.

## Loyiha Tuzilmasi
```text
bird-hand-tracking/
├── index.html   # Asosiy sahifa, HUD, kamera oynasi va boshqaruv panellari
├── style.css    # Zamonaviy Glassmorphism dizayn va barcha qurilmalar uchun responsive stillar
├── script.js    # MediaPipe Hands integratsiyasi, kamera oqimi va 60 FPS qush o‘yini mexanikasi
└── README.md    # Loyihani ishga tushirish bo‘yicha qo‘llanma
```

## Ishga Tushirish Bo‘yicha Qo‘llanma (MUHIM!)
Brauzer xavfsizlik qoidalariga ko‘ra `navigator.mediaDevices.getUserMedia()` (kamera funksiyasi) ishlashi uchun sahifa **`http://localhost`** yoki **`https://`** orqali ochilishi shart (`file://` orqali to‘g‘ridan-to‘g‘ri ochilganda brauzer kamerani bloklaydi).

### 1-usul: VS Code Live Server orqali (Eng oson)
1. Loyiha papkasini **VS Code** dasturida oching.
2. **Live Server** kengaytmasini o‘rnating.
3. `index.html` faylini ochib, pastki o‘ng burchakdagi **"Go Live"** tugmasini bosing.

### 2-usul: Python lokal server orqali
Terminalda loyiha papkasiga kiring va quyidagi buyruqni bajaring:
```bash
python -m http.server 8000
```
So‘ng brauzerda `http://localhost:8000` manzilini oching.

### 3-usul: Node.js (`npx serve`) orqali
```bash
npx serve .
```

## O‘yin Qoidalari
1. Sayt ochilganda brauzer so‘ragan **Kamera ruxsatini (Allow)** bering.
2. Yuqori o‘ng burchakda **`Right Hand Detected`** yozuvi yashil rangda yonishini kuting.
3. **`Start Game`** tugmasini bosing.
4. O‘ng qo‘lingizni yuqoriga ko‘taring yoki pastga tushiring — qush sizning qo‘lingiz balandligiga mos ravishda uchadi.
