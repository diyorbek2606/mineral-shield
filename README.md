# Mineral Shield

Kichik yer osti boyliklari (shag'al, ohak, g'isht tuprogi) qazib olishda soliq va
litsenziya talablarining bajarilishini inson aralashuvisiz nazorat qiladigan tizim.

## Tuzilma

```
mineral-shield/
├── frontend/          React dashboard (real-time monitoring)
│   └── src/App.jsx
├── ai/                Gap Analysis algoritmi + FastAPI server
│   ├── gap_analyzer.py
│   └── server.py
└── arduino/           ESP32 + HX711 Smart Gate firmware
    ├── mineral_shield_esp32.ino
    └── calibration_tool.ino
```

## Ishga tushirish

### Frontend
```bash
cd frontend
npm install
npm start
```

### AI / Backend
```bash
cd ai
pip install -r requirements.txt
python server.py
```

### Arduino
1. `arduino/calibration_tool.ino` ni yuklab, `ZERO_FACTOR` va `CALIBRATION_FACTOR` ni oling
2. Qiymatlarni `mineral_shield_esp32.ino` ga kiriting
3. `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_URL` ni o'zgartiring
4. Asosiy sketchni yuklab, Serial Monitor (115200 baud) da kuzating

## Zarur kutubxonalar (Arduino IDE)
- HX711 by Bogdan Necula
- ArduinoJson by Benoit Blanchon
- ESP32 board package

## Ulanish sxemasi
```
HX711 DOUT → GPIO 21
HX711 SCK  → GPIO 22
IR kirish  → GPIO 34
IR chiqish → GPIO 35
LED        → GPIO 2
Buzzer     → GPIO 23
```
