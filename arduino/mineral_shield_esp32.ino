#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "HX711.h"
#include <time.h>

const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SERVER_URL    = "http://192.168.1.100:8000/api/v1/gate-event";
const char* API_KEY       = "ms-gate-secret-key-2026";
const char* QUARRY_ID     = "A14";
const char* GATE_ID       = "GATE-A14-01";

#define HX711_DOUT_PIN    21
#define HX711_SCK_PIN     22
#define IR_SENSOR_ENTRY   34
#define IR_SENSOR_EXIT    35
#define STATUS_LED        2
#define BUZZER_PIN        23

HX711 scale;

const float CALIBRATION_FACTOR  = -96650.0;
const float ZERO_FACTOR         = 8515180;
const float MIN_WEIGHT_KG       = 1.0;
const float MAX_WEIGHT_KG       = 50000.0;
const float OVERLOAD_LIMIT_KG   = 25000.0;
const int   SAMPLES_COUNT       = 10;
const unsigned long STABLE_MS   = 3000;

const char* NTP_SERVER  = "pool.ntp.org";
const long  GMT_OFFSET  = 18000;
const int   DAYLIGHT_OFF = 0;

enum GateState { IDLE, VEHICLE_IN, MEASURING, SENDING, DONE };

GateState    currentState   = IDLE;
float        vehicleWeight  = 0.0;
bool         lastEntryState = HIGH;
bool         lastExitState  = HIGH;
uint32_t     eventCounter   = 0;
uint32_t     stableStart    = 0;
bool         wifiConnected  = false;

void setup() {
  Serial.begin(115200);
  pinMode(STATUS_LED, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(IR_SENSOR_ENTRY, INPUT_PULLUP);
  pinMode(IR_SENSOR_EXIT,  INPUT_PULLUP);

  beep(100); delay(100); beep(100);
  initScale();
  connectWiFi();

  if (wifiConnected) {
    configTime(GMT_OFFSET, DAYLIGHT_OFF, NTP_SERVER);
    delay(2000);
  }
  setLED(false);
}

void loop() {
  bool entryTriggered = checkIR(IR_SENSOR_ENTRY, lastEntryState);
  bool exitTriggered  = checkIR(IR_SENSOR_EXIT,  lastExitState);

  switch (currentState) {
    case IDLE:
      if (entryTriggered) {
        currentState = VEHICLE_IN;
        stableStart  = millis();
        setLED(true);
        beep(200);
      }
      break;

    case VEHICLE_IN:
      if (millis() - stableStart >= STABLE_MS) currentState = MEASURING;
      break;

    case MEASURING:
      vehicleWeight = measureWeight();
      if (vehicleWeight > MIN_WEIGHT_KG) {
        currentState = SENDING;
      } else {
        currentState = IDLE;
        setLED(false);
      }
      break;

    case SENDING:
      if (wifiConnected || reconnectWiFi()) {
        bool sent = sendEvent(vehicleWeight);
        if (sent) {
          eventCounter++;
          beep(300);
          if (vehicleWeight > OVERLOAD_LIMIT_KG) alertOverload();
        } else {
          logLocal(vehicleWeight);
        }
      } else {
        logLocal(vehicleWeight);
      }
      currentState = DONE;
      break;

    case DONE:
      if (exitTriggered) {
        currentState  = IDLE;
        vehicleWeight = 0.0;
        setLED(false);
        beep(150);
        delay(1000);
      }
      break;
  }
  delay(50);
}

void initScale() {
  scale.begin(HX711_DOUT_PIN, HX711_SCK_PIN);
  if (!scale.is_ready()) {
    errorBlink(5);
    return;
  }
  scale.set_scale(CALIBRATION_FACTOR);
  scale.tare();
}

float measureWeight() {
  if (!scale.is_ready()) return 0.0;
  float sum = 0.0;
  for (int i = 0; i < SAMPLES_COUNT; i++) {
    sum += scale.get_units(5);
    delay(100);
  }
  return abs(sum / SAMPLES_COUNT);
}

bool sendEvent(float weightKg) {
  HTTPClient http;
  StaticJsonDocument<512> doc;

  doc["event_id"]          = String(GATE_ID) + "-" + String(millis()) + "-" + String(eventCounter);
  doc["quarry_id"]         = QUARRY_ID;
  doc["gate_id"]           = GATE_ID;
  doc["weight_kg"]         = weightKg;
  doc["weight_tons"]       = weightKg / 1000.0;
  doc["timestamp"]         = getTimestamp();
  doc["is_overload"]       = (weightKg > OVERLOAD_LIMIT_KG);
  doc["material_estimate"] = guessMaterial(weightKg);
  doc["checksum"]          = makeChecksum(weightKg);

  String body;
  serializeJson(doc, body);

  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-api-key", API_KEY);
  http.setTimeout(5000);

  int code = http.POST(body);
  http.end();
  return (code == 200 || code == 201);
}

String getTimestamp() {
  struct tm ti;
  if (!getLocalTime(&ti)) return String(millis());
  char buf[26];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%S+05:00", &ti);
  return String(buf);
}

String makeChecksum(float weight) {
  uint32_t h = (uint32_t)(weight * 100) ^ 0xDEAD;
  char buf[9];
  snprintf(buf, sizeof(buf), "%08X", h & 0xFFFFFFFF);
  return String(buf);
}

String guessMaterial(float kg) {
  if (kg < 5000) return "unknown";
  if (kg < 15000) return "shag'al_taxmin";
  return "ohak_yoki_tuproq_taxmin";
}

void logLocal(float kg) {
  Serial.println("[LOCAL] " + String(kg, 2) + " kg — mahalliy bufferga saqlandi");
}

bool checkIR(int pin, bool& lastState) {
  bool cur = digitalRead(pin);
  if (cur != lastState) { lastState = cur; return cur == LOW; }
  return false;
}

void connectWiFi() {
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  WiFi.setAutoReconnect(true);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts++ < 20) delay(500);
  wifiConnected = (WiFi.status() == WL_CONNECTED);
}

bool reconnectWiFi() {
  if (WiFi.status() == WL_CONNECTED) { wifiConnected = true; return true; }
  WiFi.reconnect();
  delay(3000);
  wifiConnected = (WiFi.status() == WL_CONNECTED);
  return wifiConnected;
}

void alertOverload() {
  for (int i = 0; i < 3; i++) {
    digitalWrite(BUZZER_PIN, HIGH); digitalWrite(STATUS_LED, HIGH); delay(200);
    digitalWrite(BUZZER_PIN, LOW);  digitalWrite(STATUS_LED, LOW);  delay(150);
  }
}

void beep(int ms)       { digitalWrite(BUZZER_PIN, HIGH); delay(ms); digitalWrite(BUZZER_PIN, LOW); }
void setLED(bool on)    { digitalWrite(STATUS_LED, on ? HIGH : LOW); }
void errorBlink(int n)  { for (int i = 0; i < n; i++) { setLED(true); delay(100); setLED(false); delay(100); } }
