# Changelog

## [0.5.2] - 2026-12-30

- Minor fixes - @marxio09dio @alexlenh

## [0.5.1] - 2026-12-30

- If you started a checklist or flow while another was running, you could not cancel the new one - "cancel checklist" and the stop button now work - @marxio09dio
- The shutdown flow did not start if the last engine was shut down while another flow was running - it now starts once that flow ends - @marxio09dio
- With "Hold checklist on incorrect item" off, the FO could say "standard set" right after "are you sure" - the FO now moves on to the next item - @marxio09dio
- The FO could say "reverse green" or "decel" a second time - each is now called once per landing or rejected takeoff - @marxio09dio
- Opening the app in flight could set off callouts that did not apply, like "ten thousand" - the FO now waits for the next real one - @marxio09dio
- After closing the sim, the app still showed as connected and did not pick up a restarted sim - it now shows "Waiting for the aircraft" and reconnects by itself - @marxio09dio
- The main window was hard to read at a glance - it now shows in a word whether the FO can hear you, the current flow or checklist item with its progress, and what you can say - @marxio09dio
- A flow could end with steps that never took effect and say nothing - the main window now lists them and offers to run the flow again - @marxio09dio
- With "Hold checklist on incorrect item" off, a checklist with a failed item still showed as complete - the main window now lists what failed - @marxio09dio
- Autobrake LOW in the Landing Plan was set as MID - the FO now sets LOW - @marxio09dio
- Trim and landing elevation did not accept a typed minus sign - you can now type values like -0.5 - @marxio09dio
- The Takeoff and Landing Plan accepted a trim or altitude far out of range without a word - they now warn about it - @marxio09dio
- "Set go around altitude" dialed 0 when the go-around altitude in the Landing Plan was empty - the FO now leaves the dial alone - @marxio09dio
- The shutdown and secure flows could be started in flight - the FO now refuses them until the aircraft is on the ground - @marxio09dio
- Talking to ATC in another app could trigger the FO - a new Hold to mute button in Settings mutes the mic while held, and can be the same button as your ATC talk key - @marxio09dio
- Opening Settings with a specific microphone selected restarted the speech engine, so the FO missed anything said at that moment - it now keeps listening - @marxio09dio
- Settings needed scrolling to reach Close - everything now fits, and a Manual button opens the installed user manual - @marxio09dio
- Esc did nothing in Settings and the plan windows - it now closes them - @marxio09dio
- Voice Sensitivity worked the opposite way its name suggests - it is now called Required confidence and behaves as before - @marxio09dio
- The FO ignored commands while outside or during a checklist without saying why - the main window now shows the reason - @marxio09dio
- The preflight countdown could not be stopped - it now has a Stop button - @marxio09dio
- "You can say" showed phrases like "flaps X" - it now shows the next flap setting and the engine number - @marxio09dio
- The flight controls check gave no hint when the FO was waiting for your rudder - the main window now shows the next position to move to - @marxio09dio
- Keep on top was forgotten when CrewMate closed - it is now remembered - @marxio09dio

## [0.4.1] - 2026-11-11

- Voice commands did nothing and the microphone list only showed "Default" when Windows had the English (UK) or another non-US English speech pack, with "The language for the grammar does not match the language of the speech recognizer." in the log - any English speech pack now works - @marxio09dio
- Parking checklist now validates APU bleed, engines, fuel pumps, and window/probe heat states against the sim before marking items complete - @alexlenh
- New "Taxi (Vectored)" flow used for when vectored SID is configured - @alexlenh
- Voice hints reworked: initial climb and after-takeoff-climb phases, approach hints only when configured, and a "stop" hint before V1 on the takeoff roll - @alexlenh
- Cargo variant support: "arm slides" / "disarm slides" hints replace cabin crew variants - @alexlenh
- Flows: added Nav light and Flight directors on steps; Takeoff Data accepts "set and checked" - @alexlenh

## [0.4.0] - 2026-10-25

- Initial release of A300 version - @alexlenh @marxio09dio

## [0.3.2] - 2026-08-26

- Add GSX Support - @alexlenh
- Improve the voice hints - @alexlenh
- Bugs fixed - @alexlenh
- APU Bleed is now an orderable command - @alexlenh
- Post landing timer uses physical chrono now - @alexlenh

## [0.3.1] - 2026-04-28

- Added FO controls check in taxi flow after CA checks his/her controls - @alexlenh
- Tighter checklist validation tolerance - @alexlenh
- Added Secure procedures - @alexlenh

## [0.3.0] - 2026-04-23

- Initial release of A310 version – @alexlenh @marxio09dio
