#include "HX711.h"

#define DOUT_PIN  21
#define SCK_PIN   22

HX711 scale;

const float KNOWN_WEIGHT_KG = 10.0;

void setup() {
  Serial.begin(115200);
  delay(2000);

  scale.begin(DOUT_PIN, SCK_PIN);
  scale.tare();

  long zeroFactor = scale.read_average(20);
  Serial.print("ZERO_FACTOR = ");
  Serial.println(zeroFactor);

  Serial.println("Taroziga " + String(KNOWN_WEIGHT_KG) + " kg qo'ying...");
  delay(5000);

  long raw = scale.read_average(20);
  float calibFactor = (float)(raw - zeroFactor) / KNOWN_WEIGHT_KG;

  Serial.print("CALIBRATION_FACTOR = ");
  Serial.println(calibFactor, 2);
  Serial.println("Bu qiymatlarni mineral_shield_esp32.ino ga kiriting.");
}

void loop() {}
