# AI Based Solar-Diesel Hybrid Water Pumping System - Analysis Output

Source PDF: `AI based solar-diesel hybrid water pumping system - Ranganai T Moyo.pdf`

## Project Summary

The dissertation designs and simulates an AI-based solar/diesel hybrid water pumping system. The system combines PV modules, ANFIS-based MPPT charge controllers, a lead-acid battery bank, a variable-speed diesel generator, a fuzzy-logic energy management controller, and a 5 HP DC submersible water pump.

The control goal is uninterrupted pump supply with high PV use and low diesel generator runtime. Solar PV is treated as the primary source, the battery fills short gaps and stores surplus PV energy, and the VSDG starts only when PV plus available battery power cannot meet the pump demand.

## Extracted Design Constants

| Item | PDF-derived value |
| --- | --- |
| Pump hydraulic rating | 5 HP = 3728.5 W |
| Motor-pump efficiency | 85% |
| Required motor power | 4386.471 W |
| Daily pump operation | 5 hours/day, 10:00 to 15:00 in the thesis sizing case |
| Daily load energy | 21932.355 Wh/day |
| PV sizing loss factor | 30% |
| Worst-case peak sun hours | 4.5 h |
| Required PV watt-peak | 6336.013 Wp |
| Selected module | ART Solar 360 Wp, 39.0 V monocrystalline |
| Selected PV array | 18 modules, 3 parallel strings of 6 series modules |
| PV array capacity | 6480 Wp |
| PV array VMPP / IMPP | 234 V / 27.7 A |
| PV array VOC / ISC | 285 V / 29.1 A |
| VSDG rating | 6 kW variable-speed DC generator |
| VSDG speed range | 2300 to 2900 rpm |
| Battery capacity equation result | 3583.718 Ah at 12 V basis |
| Selected battery bank | 12 x 12 V 300 Ah AGM lead-acid batteries |
| Battery arrangement | 4 series x 3 parallel, 48 V nominal |
| Pump model | Tata 5 HP DC submersible |
| Pump head | 50 m |
| Pump rated speed | 3600 rpm |

## MPPT Model Captured

The thesis proposes an ANFIS reference model for MPPT. Inputs are solar irradiance and temperature, and the output is the reference maximum PV power. That reference is compared with actual PV power, and a fuzzy logic power controller adjusts the boost converter duty cycle.

Key extracted MPPT details:

| Item | Value |
| --- | --- |
| ANFIS inputs | Irradiance, temperature |
| ANFIS output | Reference maximum power |
| Irradiance membership functions | 5 triangular membership functions |
| Temperature membership functions | 3 triangular membership functions |
| FL power-controller inputs | Error and change in error |
| FL power-controller output | Duty-cycle increment |
| Error range | -100 to 100 |
| Change-in-error range | -10 to 10 |
| Duty-cycle increment range | -0.1 to 0.1 |
| FL power-controller rule count | 25 |

The deployable app approximates the ANFIS reference with a PV maximum-power equation using irradiance, temperature, array rating, a temperature coefficient, and a selectable MPPT efficiency. This keeps the app runnable without MATLAB/Simulink or the original 145-point ANFIS training set.

## Boost Converter Constants

| Parameter | Value |
| --- | --- |
| Input voltage | 39 V |
| Input current | 9.24 A |
| Duty ratio at MPP | 0.35 |
| Inductor | 3.7 mH |
| Load resistance | 10 ohm |
| Output capacitor | 87.5 uF |
| Input capacitor | 4000 uF |
| Switching frequency | 20 kHz |

## Energy Management Controller

The fuzzy EMC uses two inputs:

| Input | LOW | MEDIUM | HIGH |
| --- | --- | --- | --- |
| SOC | 0-20% | 20-80% | 80-100% |
| PV power | 0-2160 W | 2160-4320 W | 4320-6480 W |

The fuzzy EMC uses three outputs:

| Output | Ranges |
| --- | --- |
| Battery status | Charging: 0-0.2; Charging/Discharging: 0.2-0.8; Discharging: 0.8-1.0 |
| VSDG status | OFF: 0-0.5; ON: 0.5-1.0 |
| VSDG speed | LOW: 2300-2500 rpm; MEDIUM: 2500-2700 rpm; HIGH: 2700-2900 rpm |

EMC fuzzy rules implemented in the deployable simulator:

| PV power | SOC | Battery action | VSDG action |
| --- | --- | --- | --- |
| HIGH | HIGH | Discharging allowed | OFF |
| HIGH | MEDIUM | Charge/discharge | OFF |
| HIGH | LOW | Charging | OFF |
| MEDIUM | HIGH | Discharging allowed | OFF |
| MEDIUM | MEDIUM | Charge/discharge | LOW speed |
| MEDIUM | LOW | Charging | MEDIUM speed |
| LOW | HIGH | Discharging allowed | OFF |
| LOW | MEDIUM | Charge/discharge | MEDIUM speed |
| LOW | LOW | Charging | HIGH speed |

## Simulation Outputs Reproduced

The PDF reports these qualitative results:

- With ANFIS MPPT at STC, PV output rises to the 360 W module MPP and remains there.
- Without MPPT at STC, the same module settles around 200 W because the load resistance does not keep the panel at MPP.
- Under changing irradiance and temperature, ANFIS MPPT tracks faster and with lower oscillation than P&O MPPT.
- For EMC testing, the DC bus is regulated around 240 V across PV high, medium, and low conditions.
- With LOW initial SOC, the VSDG is called at medium or high speed when PV falls and the battery is protected.
- With MEDIUM initial SOC, the battery assists first, then the VSDG enters as PV falls.
- With HIGH initial SOC, the battery covers more of the load and the VSDG is delayed until PV is low.

The app produces daily output values for:

- PV energy
- pump load energy
- water pumped
- battery SOC trajectory
- VSDG runtime
- VSDG speed
- fuel estimate
- CSV time-series export

## Local Manual Model Training

The deployable prototype now includes a browser-side manual training panel for the ANFIS-style PV reference model. Training rows use:

```text
irradiance_w_m2,temperature_c,max_power_w
```

The app fits a local PV maximum-power model from those rows, stores it in browser storage, and uses it when `ANFIS reference model` is selected. This keeps training local and does not require MATLAB, Python, a backend, or an internet connection.

## Deployment Readiness

The generated project is ready for static deployment.

Open locally:

```text
index.html
```

Deploy by uploading these files and folders:

```text
index.html
styles.css
app.js
assets/
output/
README.md
```

No Node.js build, package install, API key, database, or backend service is required.

## Assumptions Added For The Deployable App

The thesis was built in MATLAB/Simulink and does not include executable source files. To create a deployable browser output, the following practical assumptions were added:

- The ANFIS reference model is represented by an irradiance/temperature PV MPP approximation.
- MPPT modes use planning efficiencies: ANFIS 98.5%, P&O 94%, and no MPPT 56%. The no-MPPT value follows the thesis STC comparison of about 200 W versus 360 W.
- Fuel use is an editable planning coefficient in litres/kWh because the PDF gives generator rating and speed range, but not a full fuel-consumption map.
- Water output is estimated from the 5 HP hydraulic power and 50 m head using Q = P / (rho g H), which gives about 27.4 m3/h at rated operation.

## Ready-To-Deploy Verdict

Ready. The folder now contains a static, browser-runnable simulation and the extracted analysis report. The implementation preserves the main thesis architecture and fuzzy dispatch logic while replacing MATLAB/Simulink-only models with lightweight equations suitable for deployment.
