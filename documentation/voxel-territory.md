# Voxel Territory

Voxel Territory is a first-person game for teams of 8 or 16 in AuraGo Desktop. Open **Games → Voxel Territory**. The first run requires the matching AuraGo web resource set, WebGPU or WebGL 2, module workers, a keyboard and a mouse. Use localhost or an HTTPS origin. Enable pointer lock to play as a participant. Local play needs no account, game server or AI provider.

For a local preview after building the game, run `node scripts/preview-voxel-territory.mjs`
and open `ui/reports/voxel-territory/Voxel-Territory.html` in a current desktop browser.
It defaults to German. Pass a desktop locale such as `en` to the script to change it.
The file includes the same game and worker, its own copy of the media and a credits
dialog. File storage is separate from the AuraGo origin. To test the generated file,
add `AURAGO_VT_PREVIEW=1` to the browser test environment.

## Join a multiplayer game

Choose **Multiplayer**, then [**EU · Germany**](https://auragobot.de/play/#multiplayer) or [**USA · Dallas**](https://us.auragobot.de/play/#multiplayer). Try the closer region first for lower latency. Each has 16 player slots and four spectator slots. AuraGo and the web demo open the selected lobby in a separate tab. The dedicated sites let you switch regions before joining. [OpenGame](https://opengame.io/g/v8bscryegf) keeps both lobbies inside the game. Solo play stays available without a connection.

Each region has separate names, profiles, ranks, XP and recovery codes. Switching regions leaves the other profile intact. The browser stores your multiplayer key separately for OpenGame and the dedicated site. Return through the same region, site and browser profile with site storage enabled. Your AuraGo login, local campaigns and local ranks stay on this device.

Choose a unique name of 2–20 characters. Save the recovery code privately when it appears. To move to another browser or replace a lost browser key, select **Recover profile**, enter your name and code and save the new code. Recovery replaces the previous key and code. Only one connection can control a profile at a time. The server keeps multiplayer XP and ranks.

If you already have a profile, **Back** or **Esc** takes you from recovery to team selection. Press it again to return to the main menu.

Multiplayer bots have 5% more firearm spread than offline bots at the same difficulty. This includes mounted machine guns. Player accuracy and weapon damage stay the same.

Choose a preferred team and class, then select **Deploy**. When play is full, you can follow your assigned team if a spectator seat is available. If those seats are taken too, your place in the queue is shown in the menu. A bot gives up its slot only when due to respawn. A medic can still revive it before then. If you choose **Spectate** to watch freely, use **Play next round** to request a place when the next round starts.

Press **Enter** to write to active teammates, **Enter** again to send, or **Esc** to cancel. The match continues in menus. After a short interruption the game tries to reconnect automatically. Your character remains vulnerable while disconnected. Reload the page if a server update has changed the game version.

The server measures round-trip delay every two seconds. Three readings in a row over 100 ms show a warning. Two readings at or below 100 ms clear it. Ten readings in a row over 175 ms end the connection and return you to the multiplayer menu. Choose **Deploy** again when the connection improves. Only **Spectate** without a request to play is exempt. The limits apply while queuing for a slot, waiting for a respawn or requesting the next round.

## Choose a mission

The main menu shows a live black-and-white flyover of the selected mission. Pick another map to change the footage and orders. Turn on reduced motion in Settings to hold a still view. The game returns to full colour when you deploy.

The first time you enter a map, a 20-second training film shows the route, the objectives and your team's orders. The match waits for you. Press **Space**, **Enter**, **Esc** or click to skip. Use **Watch film** in the mission panel to replay it without starting a round. Each browser profile remembers films you finish or skip. Campaign, single map and stopwatch share a film for each site. Last team standing and launcher-only matches each have their own introduction.

The narration is in German for German settings and in English for the other languages. The subtitles follow your selected language and appear only when it differs from the narration. Mission cards always use your selected language. The narrator, march and action share a narrow mono soundtrack with slight speed variation. The mechanical projector rattles underneath. The film treatment ends when you deploy.

New profiles start at **16 × 16**. Choose **8 × 8** beside the team buttons for smaller matches. The game remembers your choice. This works with all seven sites and every format. One slot is yours and bots fill the others. Both legs of a stopwatch match use the same size. Press **Tab** to compare the two rosters.

Use the arrows to switch campaigns. **Campaign** starts on the highlighted mission. Choose a side, class and bot difficulty before deploying. After a win or loss, the results show the next mission and a countdown that allows time for the radio report and the 15-second score. Select **Next mission** to start immediately or return to the menu and resume later. The countdown pauses while the game is in the background. The campaign ends after its last mission.

Choose **Single map** to play only the selected site. **Stopwatch** runs two legs on one map. Teams switch duties automatically. The second attack must beat the first time. If both attacks run out of time, the result is a draw. **Last team standing** allows three minutes, one life per player, revives and supplies. There are no objectives, reinforcements or experience awards. The last active team wins. At timeout the team with more survivors wins.

**Panzerfaust ∞** supports both team sizes on any of the seven maps. Everyone has the same launcher and unlimited ammunition. Hold the fire button to keep firing as soon as the reload indicator fills. Health packs remain available. Eliminated players immediately start the selected respawn countdown. The team with the most enemy eliminations after five minutes wins. Equal scores give a draw. This mode has no classes to choose, revives, mission objectives or XP.

Friendly fire starts enabled. The stamp on the map gives your team's assignment. Both sides include teammates controlled by the local simulation.

The fictional Axis roster varies by location. Hafenfeuer, Salzpfanne and
Sternwarte feature an Italian-led Libyan detachment. At Gießerei 7 a Black
German reservist joins the second squad in 16v16. These are individual
characters with the same class rules as their teammates. The default voxel
portrait follows the soldier's face, even under a stolen helmet. The optional
HD portrait uses a single illustrated character.

| Campaign | Site | Minutes | Objectives in order |
| --- | --- | ---: | --- |
| Sandsturm | Hafenfeuer | 21 | Port office, bridge, cargo escort |
| Sandsturm | Frostpass | 15 | Mountain tunnel, depot gate, fuel tanks |
| Sandsturm | Sternwarte | 20 | Entrance, cable, signal transmission |
| Winterlinie | Regental | 18 | Power, locks, convoy crossing |
| Winterlinie | Gießerei 7 | 21 | Workshop, crane, cargo escort |
| Winterlinie | Letzte Bergfahrt | 22 (8 × 8), 23 (16 × 16) | Valley station, cable, evacuation |
| Winterlinie | Salzpfanne | 16 | Pumps, waterworks, transport escort |

Attackers must complete all three objectives before time expires. Defenders win on time. Move into the yellow ring to claim ground or accompany a moving objective. Hold **F** for work, transmission and evacuation. Construction needs an engineer. Opponents slow progress inside the ring. Static tasks retain completed quarters. The second objective opens a passage, updating the bot routes. A separate flag can move the attacking team's initial deployment forward.

The objective strip shows the stage, completion percentage and current rate per second. An up arrow means progress for the attackers. A down arrow means the defenders are pushing it back toward a secured quarter. The estimate assumes the current pace holds. The round clock is the deadline for all remaining objectives. At the forward flag, a local countdown shows how long your team needs to keep the majority.

Stay within 4.5 metres of the wagon with a clear path to its hull to escort or contest it. If it stops, check the strip for a missing escort or damage. An attacking engineer can move within three metres of the wagon and hold **F** for six seconds to repair it. A wall or another floor blocks repairs. The wagon keeps its repair progress if you step away. A wrench marks a damaged wagon, tank or visible nearby heavy machine gun. It shows the distance, then the percentage repaired, and disappears when repairs finish.

### Frostpass

Look behind the house near the pines at the edge of the starting valley for a snowman in a striped scarf. It can break apart, leaving a hat and a pile of snow.

Stay within 4.5 metres of the tank on the attacking side. One living escort with a clear path to the hull is enough. If you leave, the tank waits. The wide tunnel carries the vehicle through the ridge. A narrower passage connects to it and exits above ground on the same side of the depot wall.

The depot gate is 43 metres beyond the tunnel exit, 2.4 metres downhill. On the right, a snow-covered rise offers a prone firing position nearly five metres above the depot. Follow the road for the shortest approach or take the longer path around the back of the hill.

Defenders can stop the tank with a Panzerfaust, a mortar or mines on the road. Each armed defensive mine that the tank drives over takes off 20 percentage points of hull integrity. Five hits disable a full-strength tank. An attacking engineer can hold **F** alongside the disabled tank to repair it. The repair takes eight seconds and retains partial progress. The tank opens the gate automatically at the end of the road and stays there as cover.

Defenders start in the depot or at the forward position in the valley. You can change your next deployment with **L**. Inside the depot, take the stairs along the wall to the balcony. A bot covers the road with the heavy machine gun and will make room when you approach. Press **F** to take over.

The steel side door to the right of the main gate as you approach from the tunnel opens automatically for defenders and scouts in a stolen defender uniform. Anyone can slip through while it is open. It starts closing after two seconds, once the threshold is clear.

A moving track that passes over a wounded character ends the chance of revival. A short cry accompanies the impact. A body already awaiting respawn leaves a mark under the track without another cry or a reset of the respawn timer.

Take an engineer to the yellow marker between the fuel tanks. With a full charge, hold **F** for seven seconds to arm the charge. Defending engineers have a 12-second countdown in which to complete a seven-second defusal. A successful detonation destroys both reservoirs. In the two elimination modes the gate starts open and there is no escort.

At the end of the round the camera rises above the last objective or the scene of the deciding elimination. The result card shows the winning colours and final figures at the bottom of the screen. Nearby bots keep moving for a few seconds. The score is final. Reduced motion holds a still view.

## Watch a match

Choose a site and select **Spectate** beside the deployment button. Bots occupy all 16 or 32 positions. The selected mission uses its current rules and difficulty. In **Campaign**, you follow the bots from that site through the last mission. Watching leaves your checkpoint and personal statistics intact.

If the browser refuses to capture your mouse, the match keeps running. Move the pointer over the game to look around. Press **Esc** to pause and **Enter** to continue.

Press **G** to see groups on the observer map. Hover over a name to highlight that group, then click the name to follow the bot. Lines connect the group members. A ring and a small arrow mark whose turn it is to move. The first name in the strip is the bot you are watching. A handoff changes the leader without switching your camera.

| Default | Camera control |
| --- | --- |
| Mouse and W A S D | Look and fly in any direction |
| Space and Ctrl | Rise and descend in free flight. When following a bot, press Space to detach at the same eye position and viewing direction. Press again to rise. |
| Shift | Fly at double speed |
| Left and right clicks or mouse wheel | Cycle through living bots on both teams |
| F or Enter | Toggle between the last free camera position and first-person view |
| G, Tab, Esc | Read-only map, scores, pause |

In free flight you can pass through buildings. The camera follows rising ground and stops at steep rock. Hold **Space** to fly over a ridge or enter a tunnel through its opening.

The camera switches to another living bot when the one you follow falls. With nobody active it returns to free flight. The strip shows the living players per side and the selected bot's name, class, health and equipment. Reassigned movement and interaction keys also work in free flight.

## Controls

| Default | Action |
| --- | --- |
| W A S D, mouse | Move and look |
| Left click, right click | Use selected item, zoom |
| 1, 2, 3 or 0, 4 | Knife, sidearm, primary, grenade |
| 5, 6, 7, wheel | Class items, cycle available equipment |
| B | Binoculars for scouts, field support and anyone with the first battle sense upgrade |
| Q, E | Lean left or right. Release before firing. |
| Shift, Space | Sprint, jump |
| C, Ctrl | Tap C to stay crouched until you tap again, or hold Ctrl for a temporary crouch |
| Z (Y on German keyboards) | Toggle prone |
| F or Enter | Interact with an object or teammate, or hold to take a uniform as a scout. |
| R, X | Reload, class shortcut |
| G or M | Open the tactical map. Click a base symbol to choose deployment, or another location to send two teammates. |
| V, then 1–4 | Radio a medic (1), request supplies (2), regroup here (3) or call for help at the objective (4). Click or use the number row or keypad. In Panzerfaust, 1 is the only call and means regroup here. |
| L | Choose the next class and main base preference, applied on deployment |
| Tab | View team scores and individual stats |
| Esc | Pause, change settings, toggle full screen or return to the menu |

Handheld weapons lift your aim and pull sideways in a repeating pattern during a burst. Counter it with the mouse, fire shorter bursts, or steady the weapon by aiming, crouching or lying down. The scout’s scope sways with each breath. Firing through it lifts your view sharply after the shot. Lying down steadies your breath and nearly halves the rise. Both machine guns lose accuracy during sustained fire. Bots fire short bursts when opponents cluster in their sights.

Hafenfeuer, Salzpfanne and Regental each have a fixed heavy machine gun overlooking the approach to the second objective. On Frostpass the gun overlooks the road to the fuel depot. Its bot gunner waits until targets have cleared either tunnel exit by four metres to identify them. Approach the gun and press **F** (Use) to take the grips. Aim with the mouse, fire with the left button and press **F** again to step away. Both teams can use it. It has its own ammunition and a limited field of fire. Long bursts spread more, especially at range. After five seconds of continuous fire the barrel hisses, wisps rise from the muzzle and the gun locks for five seconds. Short bursts leave time for cooling. Changing gunners preserves the heat. Bot gunners step up to the grips and take time to swing the barrel and settle their aim when changing targets.

Panzerfaust, mortar and airstrike blasts can disable an exposed gun. An engineer can hold **F** or use the repair tool beside the wreck for twelve uninterrupted seconds. The launcher-only mode has no emplacements.

The radio menu leaves the match running. You can keep moving while you choose a call. Firing, aiming and using an item stop when the menu opens. Press **V** again to close it without sending a call.

The map, scores and class screens pause the local match. Use the same key or the return button to continue. Losing focus pauses the game. Click **Resume** to recapture the pointer. In settings, click a binding and press the desired key. Reusing an assigned key swaps the bindings. Escape cancels a binding change. Graphics quality, motion, volume, mouse sensitivity and field of view are adjustable.

### Field display

The round compass turns with your view. Your heading stays at the top. Turquoise dots are teammates. Red contacts are last seen positions from your team. A hollow dot means the sighting is over a second old. Without fresh visual contact the marker stays put and disappears after 30 seconds or on respawn. The same rules apply to **G**. Free flight and the spectator overview show both teams.

The green bar shows stamina. The white bar shows health. The default portrait uses your team's voxel soldier. You can switch to the HD portrait in Settings. Both react to injuries, healing and helmet loss. Reduced motion keeps the expression still. The stars show your skill levels. The right-hand bar shows class charge.

### Character movement

Bots give each other room at a shared destination and wait their turn on ladders. The rotating mill wheel blocks movement until the mill collapses. If the spectator camera enters a character, the view temporarily hides that model.

Watch a teammate in free flight to see each boot stay in place during the supporting part of a step. A turn starts with the gaze and shoulders, followed by a shift of weight and small pivot steps. Running, changing direction, ducking, crawling, jumping and landing use the figure's actual motion and the ground under each foot. The same stride drives the first-person hands and the alternating footstep sounds.

These poses leave movement speeds, hit detection and mouse aiming unchanged. A brief muzzle flash lights the hands and nearby surfaces, followed by a wisp of smoke. The flash follows the animated model in first person and while watching bots. **Reduced motion** disables the flash, its light and smoke, idle glances, breathing sway, hand drift and camera bob.

When a bullet wounds a standing or running soldier, they can buckle onto both knees and pitch forward, stagger two short steps with their torso bent, collapse freely or fall with the impact. Forward falls need room and level footing. The same movement plays for teammates and spectators, even if they arrive after the hit.

A falling character first reacts to the hit. A joint simulation then takes over. Knees and elbows each bend in one plane and in opposite directions as the body rolls. The shoulders and hips can turn only within their range of motion. The neck and ankles have their own limits. Shoulders, arms, boots and the backpack can catch on cover. A limb below a crater rim braces against the side of the step. Loose equipment can land separately. A falling floor or a nearby impact can move a resting body again. A wall can shield the torso while an exposed arm still moves. A direct hit that leaves a standing soldier at ten health points or less can tip them through an open upper window or over a tower rail. A fallen soldier can catch at the hips with their arms and head hanging outside. A medic can still reach them from inside during the revival window. If the support breaks, the body falls. A soldier who still has health left can tumble over the edge and takes normal landing damage. A falling soldier can slide down another soldier’s shoulders or rest across their legs. When the lower soldier gets up, the upper one settles again. **Reduced motion** keeps the original animated fall unless another body is supporting it. Hit detection, the first-person camera and revival use the same rules in both modes.

Wounded characters breathe at different rates, lift their head and shoulders and occasionally raise a hand. Some try a second time. Others let the arm drop with exhaustion before their head sinks back down. When there is room on only one side, they favour the free arm. If the ground gives way during the gesture, the arm relaxes as the body falls. After a few seconds on the ground, some try to get away on hands and knees. A casualty pinned under another body or resting on top of it stays still. A new fall can interrupt a crawl. With room to move, casualties can crawl about one to one and a half metres, using an even rhythm, favouring one arm, taking quick low steps or reaching forward with a pause to look around. They stop if the route becomes unsafe or a medic comes close.

Players and bots do this automatically. During a tank escort, casualties within 18 metres of the tank wait for help in place. Once it parks at the depot, new casualties can crawl there too. The 30-second revival window stays the same.

During a revival, bot medics step close, bend their knees and lean towards the wounded teammate. They look at the person they are treating and reach down with both hands. If you follow a medic as a spectator, the view turns towards the patient. When you play as a medic, you keep control of the camera. Medics remain vulnerable while treating someone. Aim at the lowered head or chest.

After a revival, characters brace themselves, gather their feet and stand up from their current position. Four variations take the character's landing position into account. Moving shortens the transition. You can aim and move immediately. **Reduced motion** skips the gestures, repeated crawling motions and camera sway and uses a short transition.

### Graphics and performance

The game uses an embedded WebAssembly module for bot routes, structural connections, loads within damaged parts and the constraints that hold moving bodies together. It works offline. If your browser blocks WebAssembly, the game runs the equivalent JavaScript calculations. The game selects WebGPU when the browser provides a suitable hardware adapter. If initialization fails or the device becomes unavailable mid-match, the game switches to WebGL 2 and keeps the current round running. The active renderer appears under **Settings → Graphics**.

Wood grain follows each board and stays aligned when a blast breaks it. Oiled stocks catch a broader highlight than polished steel. Sandstone has visible layers, limestone has small pits and granite has brighter mineral flecks. Leather boots and painted helmets pick up light as you move. Gun barrels and receivers are nearly black with a soft sheen. The scout rifle has a translucent blue lens. Polished knife blades reflect a sharper strip of light and fresh blood has a wet sheen. These materials work on WebGPU and WebGL 2 at every graphics setting.

Turn on **Anti-aliasing** in Settings to soften stair steps on silhouettes, rooflines and weapons. The filter follows edges and preserves the colour and lighting of the scene.

**Comic book style** uses the original colours with fine ink lines, halftone dots in the midtones and hatching in the shadows. When you select both effects, the game smooths edges before adding the print pattern. Both work with WebGL 2 and WebGPU, including ray tracing. The HUD and crosshair stay sharp. The game saves each checkbox independently. Both default to off.

Occasional gusts move snow, sand, dust or spray along exposed ground. Reduced motion disables these gusts. Falling masonry kicks up more dust. A loose slab must have a grounded support path to stay in place.

New profiles start with **Automatic · 50 FPS** and Ultra effects wherever supported. Select it in **Settings → Graphics** to enable it for an existing profile. The game keeps your previous manual setting until you change it.

Enable **Show FPS** in Settings to see the measured frame rate below the round timer during play and spectating. It appears after the first sample on any quality setting. The counter is off by default and the game remembers your choice.

Automatic measures active play in one-second windows, ignoring the longest frame in each. It starts at up to 160% of the window dimensions on high-density screens, with a ceiling of about 3.32 million internal pixels. Text stays at display resolution. Software rendering starts at half resolution. Open Settings during a match to see the current automatic quality, render scale and latest measured frame rate. A display cap can keep the measured FPS low even when the graphics card has time to spare. The 50 FPS target depends on the display and hardware. Faster displays remain uncapped.

On WebGL 2 and classic WebGPU, fixed lamps light nearby walls and paving even when you watch from across a square. Street and tunnel lamps stay independent at entrances. Broken bulbs and power failures still darken the affected surfaces.

On **WebGPU**, classic High and Ultra use screen-space effects and a light grid. The renderer combines the current view with a coarser 3D grid of the surrounding buildings. Indirect light reacts to lamps, fires and new openings. Reflections pick up moving objects, fire and smoke where they appear on screen. Water ripples distort reflections, while wet paving reflects the scene unevenly. Moving objects outside the view may be missing from reflections. Every quality level draws smoke by sampling its density between the camera and the nearest solid surface.

Each district has its own sky, haze and colours, from the blue harbour night to the yellow noon over the salt pans. Distant hills fade into the air, water catches the sun and the lamps, and beams fall through windows into dark rooms. WebGPU and WebGL 2 show the same sky, WebGL 2 with fewer cloud details.

Classic **Ultra** on WebGPU adds finer cloud layers with sunlit edges. Breaks in the clouds reveal stars at night. The same sky appears in reflections. In Regental, raindrops send small rings across exposed puddles on both WebGPU and WebGL 2. **Reduced motion** turns those rings off.

Check **Ray tracing** in Settings on supported WebGPU hardware for full RT4. This setting needs a fast graphics card. Sunlight and lamps cast moving shadows, light bounces off nearby surfaces and wet streets reflect the scene. You can see the bed beneath the water and light patterns along the banks. Church windows colour the incoming light. Smoke curls upward, casts soft shadows and catches light along its thinner edges. Explosions cool into drifting soot. **Ultra** keeps the classic lighting at the same detail level.

The **Ray tracing** checkbox defaults to off. While it is checked, the graphics selector shows Ultra and stays locked. RT4 keeps all effects active even at low frame rates. Clear the checkbox to restore your previous graphics setting. **Automatic** never starts ray tracing on its own.

The game prepares the extra shaders only when you enable ray tracing and leave Settings, or before the menu opens if you saved it enabled. The shaders can be reused until you close the game. If preparation fails or your device lacks support, the game uses your classic graphics setting and shows a notice in Settings. You can still clear a saved checkmark.

In rain, paving reflects the sky and nearby lights. Earthen paths darken to damp clay with a soft sheen at low viewing angles. Roofs, awnings and upper floors shelter the ground. A hole in the roof lets rain reach the next floor. The ground floor stays dry until there is an opening through every floor above it.

On **WebGL 2**, Ultra traces indirect light through a coloured voxel grid. Nearby walls pick up colour from sunlit stone and glowing windows. Walls soften the light from lamps and fires on the other side. Ultra also adds denser foliage, layered smoke and sunbeams. Fine contact shadows and softer shading in corners add depth. Wet paving in Hafenfeuer, Regental and Gießerei 7 reflects scenery, lights and fires. Wet roofs, water and paving use the current view for detail and fall back to a coarser 3D view of buildings and sky beyond the screen. Moving objects only appear in reflections while visible. WebGL Ultra requires floating-point render targets and large 3D textures. If unavailable, a saved Ultra setting runs at High.

Selecting a fixed level disables automatic changes. Graphics settings leave simulation speed, visibility rules and the HUD layout unchanged.

Each mission has its own shop signs and skyline. Look for the harbour tug, wind pump, observatory telescope, waterwheel, foundry galleries and cable car. Lanterns, pennants, umbrellas and fir garlands hang over the streets. The walls carry climbing plants, carpets, skis, lobster pots and furnace vents. Lights burn in the houses beyond the perimeter and birds circle above the roofs. Gulls, sparrows, pigeons and crows peck in quiet corners. They fly up when somebody comes close, fires or sets off a blast nearby, and settle again where it is calm. Moths circle the lamps at night, fireflies and butterflies drift over the grass. In the cold, soldiers leave clouds of breath and trails in the snow, and the wind blows snow off the summits. Raindrops burst on open ground, and the lighthouse sweeps its beam over the harbour. These details never block movement or shots. Garlands and wall pieces fall with the building that holds them. **Reduced motion** holds the flames, smoke and lighthouse beam still, removes flying embers, precipitation, breath and small animals and stops decorative machinery. Mission objects still follow the match.

The engineer's carbine rises slightly with each shot, including while aiming. Rapid shots climb further. Crouch or lie down to steady it.

A bullet can push you a few centimetres in its direction of travel. Crouching or lying down reduces the push. The struck limb recoils and the view briefly jolts, then returns to your aim. Reduced motion disables these animations.

Nearby mortar and airstrike impacts briefly shake your view. Reduced motion disables the shake. A hit turns the edges of your view red and fades over 0.3 seconds. The centre stays clear. A red arc points toward the source of incoming fire and follows your turn. A confirmed body hit gives you a short click and a white cross. A headshot adds a gold ring and a higher ping, even after the helmet comes off. If you damage a teammate, two red bars and a descending double tone warn you. Misses, blocked friendly fire and shots on already downed players give no confirmation. Reduced motion keeps the marker still. A two-part equipment sound and a short message signal your return to play after a respawn. Hits on other players scatter small red voxels. Blood pools spread under fallen players after ground contact and clear on revival or respawn. The launcher projectile leaves a brief luminous trail visible from first person and spectator views. Breaching a building throws fragments in the colours of the destroyed wall. Reduced motion softens the red tint, keeps the pools still and suppresses airborne fragments and droplets.

### Class equipment

The numbers in the class panel select items. Left click activates the selected item. Equipment, charge and ammunition are separate. The sidearm and primary keep independent magazines when you switch.

The ammunition display shows rounds loaded, magazine size and spare rounds. For example, **36/36  +0** means one full magazine with no spare rounds. Picking up an ammo pack automatically reloads an empty primary or pistol if you have it in hand.

If you select an empty grenade or explosive slot, you hear a short blip and see a message while your current weapon stays in hand. The mouse wheel skips these slots. Smoke, timed charges and remote charges become available again when your class bar reaches the displayed threshold. You can still trigger a remote charge you already placed.

| Class | 3 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- |
| Soldier | Heavy machine gun | Launcher, then flamethrower at two soldier stars | Mortar | Binoculars after the first battle sense upgrade |
| Medic | Compact automatic | Syringe | Medipack | Binoculars after the first battle sense upgrade |
| Engineer | Carbine | Tools | Timed charge | Mine |
| Field support | Compact automatic | Binoculars | Ammo pack | Binoculars and air support |
| Scout | Scoped rifle | Smoke | Remote charge, then trigger | Binoculars |

All five classes carry a knife on **1**. The first-person swing and the animation on another player share a clock. A swing consumes no ammunition. Only a nearby character in front of you can be hit, and solid cover stops the swing. A short cry from the target confirms damage.

At two soldier stars (50 soldier XP), press **5** and hold fire to use the flamethrower. The jet reaches eight metres and ignites wood and fuel. One second of direct contact costs an unprotected target 30% of maximum health. A full tank lasts eight seconds and an ammo pack adds a third of a tank. Panzerfaust ∞ keeps its unlimited launchers.

In class-based modes, soldiers start with three mortar rounds. Select **6** to see a gold landing marker and its distance. The marker follows the same arc as the in-game projectile, including intervening scenery. The HUD reports a blocked path if the arc cannot start. A launch costs 60% of the class bar before upgrades.

As field support, press **B** or **5** for binoculars. Point at a visible surface under open sky and click. The HUD shows the distance, calls remaining and time to arrival. Both sides share two calls per round, including bots. A new stopwatch leg resets the count. An invalid target costs nothing.

The aircraft reaches the drop zone ten seconds after marking. Four to six bombs fall across a 30-metre circle. Each impact breaks all remaining window panes within 100 metres. Within 30 metres of each impact, the pressure wave can bring down sections of walls already damaged by gunfire or explosions. Broken glass alone leaves the masonry standing. Falling debris can injure soldiers and provide cover once it lands.

In the open, soldiers within 50 metres can be knocked off their feet. On level ground, the maximum throw of ten metres falls to 2.5 metres at 25 metres. Walls can shield soldiers from the blast. Street craters reach 1.5 metres deep, or 0.625 metres above underground passages to preserve the tunnel lining.

You can hear airstrikes anywhere on the map. A bomb within 45 metres muffles the surroundings and leaves a fading ring in your ears. Normal hearing returns ten seconds after the last nearby impact or immediately when you enter a tunnel. Inside, you still hear the bombs without the ringing. A wall can protect you from the pressure wave while the blast still affects your hearing.

Every district has worn tracks, broken stretches of paving with exposed soil and grassy verges. Their colours also appear on the map. With the engineer's **7** selected, look down to see the placement brackets. Green means the position is available. Red means the surface, space or charge prevents placement. Stone, intact paving, stairs and upper storeys stay hard. A rejected click preserves your charge. Each team can have ten active mines.

If a pressure mine clicks and hisses beneath you, stop moving. You can wait on it indefinitely. Taking another step, jumping or losing contact sets it off. A nearby engineer can disarm a revealed mine while you stand still.

Turquoise flags identify your team's mines on the ground and map. Enemy mines have no public marker until a scout centres one in the binocular view (**B**) and finishes the scan. Losing sight, including in smoke, interrupts it. A completed scan adds a red flag for the scout's entire team. Level four battle sense only provides a private nearby outline. Bot engineers use the same ground and placement checks. Bots steer around friendly and identified enemy flags. Engineers can clear revealed devices with their class tool. A new match or the next stopwatch leg resets all devices.

### Team movement and cover

Watch a pair in free flight. A third bot can join when the objective is contested, a teammate goes down, the pair takes damage or the two have spotted different opponents. Groups can operate independently across the map. A pair can keep working when one of the three leaves. Reloading, injuries and a blocked route can bring the next handoff forward.

On equally short routes, bots favour cells away from recent casualties and teammates already heading for a doorway. Their individual preferences stay stable between decisions. When one bot spots an opponent, a nearby teammate can move a few metres while the first holds a corner or crouches behind cover. They switch roles after arrival. A bot can duck back when hit or reloading. Bots pause behind a crate before peeking again, even if crouching briefly hides an opponent. They reconsider when the crate breaks. Movement eases into a stop, a turn or a crouch. Each bot needs its own clear view before it fires, even when a partner just reported a contact.

Bots identify opponents inside their field of view up to 150 metres away in daylight. In **Hafenfeuer**, **Gießerei 7** and the tunnels the limit is 75 metres. A hit or a map marker can never reveal someone behind a bot. Smoke and solid cover still block sight.

Bots with no living teammate within 20 metres turn their heads toward enemy footsteps less than six metres away. They notice a Covert Ops scout moving at crouch speed or slower only within two metres by sound. Walls muffle distant steps. A sound tells a bot which way to look. It still needs to see you to identify you.

Cracking masonry warns the whole group. Bots in the path of falling material try to get up and sprint to a clear spot on their own floor. An intact intermediate floor can protect someone below. The same rules work with the game muted and in Spectate.

Each side can assign one bot to lie in wait near an objective. Look for an open view at ground level with cover close by. The guard gets up when smoke blocks the view, an opponent gets too close or a new order calls the guard away. Rescue calls, ladders and escape from immediate danger take priority over holding a position.

When an opponent holds a position, one bot can keep watch from cover while another takes a side street and approaches from behind. In **Hafenfeuer** and **Gießerei 7**, the team can send the second bot underground if the far exit offers a useful approach. You can follow the runner in Spectate. The team remembers the reported position, so moving out of sight can throw off the detour.

Bots slow down near a crowded goal and take a short detour around a wagon or tank blocking their route. The vehicle remains solid when it stops or turns. On ladders, bots face the rungs in both directions and use the handrails to climb over roof edges and well rims. A change of orders takes effect after they step off.

If rubble traps a squad in a crater, bots look for a climbable edge and can backtrack through a rear exit. They also recognise repeated pacing near a blocked route. For eight seconds, teammates within six metres can use the warning to find another way around the obstruction.

### Heights and cover

Gold ladder symbols on **G** lead to two lookout towers and two tall houses per map. Inside each house, a corner ladder serves three upper floors. Outside, a steel ladder with yellow grips leads straight to the flat roof, 12.8 metres above the street. To climb down, return to the striped plate between the grips and hold **S**.

Face the ladder and walk or sprint toward the rungs (**W**). You can approach at an angle or start right against the ladder. Its back blocks you until you go around to the front. Strafing past it leaves you in control. Once on the rungs, use the mouse to look around freely. You and the bots climb at 1.55 metres per second and descend at 1.8 metres per second. Hold **S** to descend. Releasing both keys pauses on the rungs. Each landing gives you a moment to step off before you climb further. Strafe or jump to let go mid-climb. When a ladder breaks, anyone on it falls and bots abandon that route. Its symbol disappears from the map. Interior and exterior ladders can break independently.

You can jump onto a roof parapet or an open windowsill. Your character ducks under the lintel automatically and stands again when there is room. The steps in the landscape are walkable. Contour lines identify raised ground. Mortar impacts leave stepped depressions in the street or hillside that you can walk through.

On **Sandsturm → Hafenfeuer**, look for the twin copper roofs between the port office and the bridge. All four doors lead to the crossing in the nave. Enter through the south portal between the two towers and turn right immediately. The ladder on the east wall goes straight up to the open bell chamber, 15.6 metres above the floor. Walk forward facing the brass rungs to climb. Release forward on the platform. Return to the hatch and hold **S** to climb down.

### Underground routes

On **Sandsturm → Hafenfeuer**, look for the gold rings on **G**. Each marks a well. Walk forward between the brass grips to descend. You turn to face the ladder and turn back toward the passage at the bottom. You can look around with the mouse. Release the key to pause. At the other end of the torchlit crypt, face the rungs and walk forward to climb out.

On **Winterlinie → Gießerei 7**, the gold stair symbols mark two open stairwells with amber rails. Follow the service corridors between the northwest and southeast districts. The passages loop around five junctions and include dead ends.

Below the street, you hear water dripping in the crypt or a low mechanical hum in the works. Outside sounds fade as you descend. **G** shows the lower floor and highlights a continuous route between the openings. Both teams can use either entrance. In free flight, descend through an opening to follow the same route.

Hits chip the tunnel walls, floors, steps and vaulted ceilings. Blasts tear away the facing in layers, throw fragments into the passage and leave soot on the exposed stone. The rock behind the lining stays solid. The walkways remain usable and the street above stays sealed.

### Damage to scenery

Above ground, blasts can punch holes in floors, roofs and raised walkways. A section cut off from its supports falls away. A wide gap in a load-bearing wall can bring down the rooms above it. Windows along the broken edge shatter. If too little support remains or the load shifts too far to one side, the whole structure can collapse. Watchtowers and landmarks can fall too. Losing a gatepost or severing the crossbeam brings the gate down, even when raised. The mission objectives stay active.

Heavy damage can cut power to one floor or the entire building. Lamps go dark and the warm glow fades from the windows. Intact bulbs can still shatter if hit. Daylight and fires can still light a damaged room.

Buildings and landmarks account for the weight and position of remaining material. One-sided damage can leave enough wall area but concentrate too much pressure on one side. The game also checks how much weight the remaining walls support between storeys. Upper floors can break away above an intact ground floor. Heavy debris can punch through the next floor on impact. When supports fail unevenly, the weakened edge falls first. Upper sections travel farther as the frame tips. Fragments that reach the ground raise dust and form cover around their impact points. When a wall, floor, piece of furniture or street object takes damage, the game checks its remaining material in 12.5 cm cells. Adjacent cells share loads through their faces. Thin connections can break under the weight of an overhang and cause further failures. Intact parts sleep and larger falling sections travel in groups to keep the simulation responsive. Up to 32 large fragments can roll and bounce against the surroundings after impact. Smaller debris follows simpler paths. Settled rubble provides the same cover at every graphics setting. Loose stones, branches and undergrowth respond when a new crater removes their support. Fresh rubble settles against the crater floor or rim.

Raised footbridges need both uprights, a supporting stair and a continuous path through the planks. A railing cannot hold a broken span up. Destroying a support or blasting a crater beneath a post can bring down the walkway.

Within 10 metres an unobstructed explosion can push you or the bots off balance. At a distance of one metre, a launcher, mortar or bomb blast throws a standing character about two metres over level ground. Hand grenades give a much shorter shove. If one explodes less than a metre away with no cover between you, you die immediately, even if you threw it yourself. At exactly one metre normal damage and revival rules apply. After a knockdown you lie still for 0.7 to 1.5 seconds from landing. Getting back up takes another 1.65 to 2.05 seconds. Under low cover you can finish in a crouch. Walls interrupt the flight and falling from a ledge can cause extra damage. Bodies on the ground slide a shorter distance. A blast never restarts an existing respawn timer.

Falling sections can injure or incapacitate you and the bots. Damage depends on the size of the piece and how far it has fallen. You can move clear before impact, and intact floors overhead can stop falling debris. The same rules apply with reduced motion enabled.

The crowns of fallen trees block bot vision. Bullets can still pass through the leaves.

Listen for cracking supports, falling masonry and the impact. Some rubble catches fire for up to 18 seconds. The fire dies if the pile beneath it breaks apart. A tree falls on the tenth bullet hit to its trunk or after a single direct launcher or mortar hit. Trees snap at different heights. The crown tips with the trunk and settles beside the broken stump, with lower branches spreading out along the ground. Bots move away from falling structures and trees, find new routes and use surviving rubble for cover.

The rail wagon blocks sight and shots as it travels, turns or tilts after damage. Parked vehicles, gates, walkways and market awnings also provide cover. Bots can remember where they last saw someone. They need a clear view to keep tracking a moving opponent, even one marked by a scout.

Frosted white windows line the bell tower above the coloured glass. The cathedral has two rows of pews, a side altar and a pipe organ. The rose windows and tall stained-glass windows lose individual panels when damaged.

All seven districts have furnished ground floors and upstairs rooms. Look for sewing machines, typewriters, medicine bottles, pendulum clocks, folded linens and luggage. A few homes contain the bodies of civilians. They are part of the scenery. The furniture leaves the doorways and ladder landings open. Larger pieces can block movement and sight, and take damage. Coats, clocks and curtains come down with their wall mounts.

Each district has two timber sheds and two wooden outhouses. You can step inside, look out of the side openings and damage the walls and roofs. Look for workbenches with tools and paint tins in the sheds and a small heart by each outhouse door.

Four fictional German and French newspapers cover some ground-floor panes. Both sides see the paper. It blocks sight until the glass breaks. Look for an uncovered transom above it.

Six original framed landscapes hang alongside weathered posters. Painted enamel signs identify local buildings. All three follow holes in their supporting walls and pick up the same uneven soot deposits as the surrounding masonry.

Impacts leave irregular dark marks on the remaining material. Marks on gate slats follow the door as it rises or turns. Removing a wall section or a gate removes the marks it carried.

A pistol hit takes a 12.5 cm cell out of an ordinary wall. Repeated hits deepen the opening. You and the bots can see through ordinary panes between the window bars. Reflections grow stronger at shallow angles. The first hit chips and cracks the glass. The second shatters it. Existing open windows stay open. Repeated hits can break the striped brick panels beside archways. A pair of crates loses its lid on the struck side first. Two more stages strip away planks and lower the cover. You can see and move through the resulting gaps as soon as they are large enough. Only the final collapse leaves burning rubble.

Cratering the street beneath a prop can remove its last support. Blasts tear away the exposed side of parked cars, lorries and tanks. With further damage they crumple into burning wrecks that still block low shots. You can clear a path through the remaining chassis. Bots update their routes as gaps open. Market stalls and carts lose their upper sections before the base gives way. Wood splinters, pieces of metal, earth and stone bounce differently. Launcher and mortar impacts also leave stepped craters in the street.

Each district has eight red fuel drums marked with a flame. A hit makes the drum explode, damaging nearby players and scenery. Adjacent drums can go off in sequence. Fireballs, smoke and dust have depth from every viewing angle. The dense core of a fresh explosion briefly blocks bot vision. Soot streaks remain on exposed walls, props and pavement for the rest of the round. Blasts cut stepped openings through masonry and can clear several obstacles at once. A breach updates collision geometry, sight lines and bot routes together. Broken brickwork remains visible around the opening. Debris fires fade after eight seconds on ordinary props, thirteen seconds at breaches and fourteen seconds at fuel drums. Nearby window flames and burning debris cost health. Step away or get behind solid cover. Heat diminishes with distance and as debris burns out. Overlapping flames count only once per damage pulse. Bots take the same damage and try to avoid the fire. Smoke and steam cause no heat damage. Mission gates still follow the objective sequence. Small chips in walking surfaces leave the movement plane intact. Air support requires open sky. Scouts can use right-click zoom for a magnified view from upper floors.

### Damage and reinforcement

Drops of up to 1.65 metres are safe. Longer drops cost health according to the distance from the highest point to the landing. A fall of 7.6 metres or more always leaves you down. From 9.4 metres the fall is fatal and you respawn after ten seconds or leave the round in single-life mode.

The health and stamina bars are separate. Sprinting and jumping spend stamina. Crouch or lie still while prone to improve accuracy. Double-tap forward while holding **Ctrl** to lie down. Crawling prevents shooting, equipment changes and reloading.

Each medic adds ten team health points, up to 125 before skill bonuses. Damage depends on the selected item, range and hit zone. Leg hits do less damage. Head hits apply double damage with a minimum of 50 points. The first hit on a helmet reduces that value by 20% before temporary protection. A medic regenerates three points per second below regular health and two per second up to 112% of it. Other classes need a pack.

At **1 to 5 HP**, a soft heartbeat accompanies a slow red pulse at the screen edges. Reduced motion keeps a steady tint. Healing above five, going down or entering free flight stops the warning. In spectator view it follows the soldier you are watching.

You hear a short pain grunt when a bullet hits you or the bot you are watching. Other soldiers are audible within two metres. Eight recordings rotate, with a short gap during bursts. Shooting a wounded soldier produces a brief upper-body flinch unless reduced motion is enabled.

A hard fall has a distinct landing sound. Longer drops can trigger one of three screams. Knocked-down soldiers make a brief, quiet effort as they get up. Medics sometimes reassure the person they are treating. Their words carry less than three metres. Subtitles for a wounded soldier’s pleas follow the current listener and clear when the voice becomes too faint.

At zero health, you and the bots normally have 30 seconds for a medic to revive you. A lethal throw very close to a powerful explosion can cause immediate death. A separated voxel limb or head and the additional blood spray appear only with reduced motion off. Use **V** to call for help. A red cross marks a teammate who can be revived. Further damage can finish a casualty sooner. To give up, press the jump key (**Space** by default).

Choose **Respawn** in the lobby for a **10-second** countdown (default) or **3 seconds** for quicker returns. The choice is saved on this device and applies to both teams, including bots and both Stopwatch rounds. Death or giving up starts the countdown. The 30-second opportunity for a medic to revive you stays the same. Watch a living teammate during the wait. Left and right clicks switch to the next or previous teammate. The view switches automatically when that teammate falls. Last team standing keeps the single-life rule, so there is no surrender or respawn.

You and the bots have **five seconds** of protection after spawning to reach cover. A medic's revival gives you two seconds. Attacking ends protection immediately.

A revive keeps the current class and equipment. Regular deployment restores the helmet and applies the selected class. A lost forward position falls back to the available spawn.

### Supplies and teamwork

Each site starts with five supply racks and two additional first-aid bags. If a crater undermines a rack, look for its new position up to six metres away on level ground. If no suitable spot remains, the station is lost for the round.

Follow the green crosses and amber bars on the map. Walk over a pack to use it. You can also press **F** within 2.15 metres of a first-aid bag. A full-health message or a refill timer explains why a bag is unavailable. Each rack symbol disappears while its slot is empty. Rack slots replenish independently after eight seconds, loose bags after eighteen. A dropped bag remains for thirty seconds. Both teams and the carrier may collect it. Walls and floors block collection.

- Medics select **6** and click to drop a pack worth 20 health points. Select **5** and hold the left button for 3.5 seconds beside a fallen teammate. Only one medic can treat a casualty at a time. Another medic can help someone nearby or take over after an interruption. Releasing early or losing contact saves the syringe and resets progress. A regular revive restores half the player's ordinary health. Medics start with ten syringes. The revival radio line plays only when you revive someone or receive a revive, at most once every 35 seconds.
- Support selects **6** and clicks to drop ammunition. A pack adds one primary magazine and sidearm ammunition up to each limit. It replenishes a medic's syringe stock by one and both of the soldier's special ammunition reserves by one each. Both types of bag need half a power bar to deploy. Each spends 25% of a full bar before upgrades.
- Engineers select **5** and hold the left button to build a command post or repair a stopped transport. A working post speeds up class recharge for its team. Enemy engineers and scouts can disable it. If your post is under sabotage, hold **Interact** beside it as an engineer or scout. Progress stops while both sides work on the post. Defenders can interrupt an escort. Only engineers can repair and defuse. Repairs take six seconds for a wagon and eight for a tank. With **5**, hold the left button for 2.5 seconds to clear a known mine or seven seconds for a charge. To arm a timed charge, select **6** and hold the left button for seven seconds. The 12-second countdown starts when arming finishes.
- A scout can select **6** and click once to place a remote charge on clear ground. Release the button and click again to detonate. The indicator shows whether the site is clear and how long you need to wait. Before upgrades, smoke costs half the class bar and a remote charge needs three quarters.
- Scouts have smoke on **5**. The cloud spreads and blocks bot vision even at close range. It keeps spreading as it thins over the last 4.5 seconds and clears ten seconds after impact. Bots can see through the thinner edges first. You can still collect supplies inside it. All graphics presets show volumetric smoke.
- To take a uniform as a scout, stay beside a fallen opponent and hold **F** or **Enter** for 1.8 seconds. You can do this during the revival window and until the opponent returns. Only one scout can take each uniform. The fallen opponent remains in light-coloured boxer shorts until revival or respawn, warning teammates that a scout may be nearby. Enemies see the fallen player's name, team colours and class outfit. Your teammates see the stolen outfit with a small turquoise mask above your head when they have a clear view. You keep your own skills and equipment.
- Firing, using offensive explosives or going down ends the disguise. A knife swing or smoke cloud preserves it. Bots treat a disguised scout like a teammate when deciding whether to fire. Stray bullets and explosions can still hurt the scout.
- To expose a disguised opponent as a scout, face them within **2.5 m** with a clear view and press **X** or click in binocular view (**B**). Bot scouts check automatically at the same distance. The disguise comes off and your team sees a red crossed-out mask above the scout for four seconds while they remain visible. Ordinary spotting still reaches 35 m.
- Soldiers can brace for five seconds with **X**.
- When both the magazine and reserve run dry, pulling the trigger gives one short click. If you have rounds in reserve the weapon reloads.
- Each new star across the seven skill tracks earns a promotion. A short fanfare accompanies your new rank, insignia and skill stars. The Allies and Axis each have 29 grades including the starting rank. Some officer ranks have intermediate grades for gameplay. **Tab** shows your current rank.
- Choose **Settings → Reset all ranks** in the menu or during a pause, then confirm to clear your XP, stars and rank bonuses in the round and the saved campaign. Your campaign map, settings and match statistics remain intact.
- Press **Tab** to see class skills, light weapons and battle sense. Upgrades unlock at 20, 50, 90 and 140 XP. Giving a teammate a pack awards one point on pickup. Reviving a teammate awards four. Medic upgrades improve starting supplies, reduce pack cost, restore full regular health on revive, then unlock adrenaline with **5** twice and a click. It spends a syringe and a full charge for ten seconds of protection and unlimited stamina.

Each player and bot has two hand grenades per mission in class-based modes. Ammunition packs, revivals, respawns, changing class and the return leg in Stopwatch leave your remaining count unchanged. Bots save them for groups, entrenched enemies and contested objectives. When one lands, listen for a nearby warning and move behind solid cover or out of range.

If the escort tank or wagon breaks down, attackers hear a repair order and defenders hear a call to prevent repairs. Arming a charge at the active fuel depot prompts attackers to guard it and defenders to defuse it. Charges elsewhere stay off the mission channel.

Select a class in the briefing to see its duties above the equipment list.

An engineer can attack a tower or building after a recent team sighting of an elevated enemy or multiple enemies inside. If a group is spotted nearby, the engineer can also deny them a perch with a clear shot at the objective. The engineer approaches a pillar or interior supporting wall, checks teammates are clear, arms a charge and withdraws. Close threats and incoming fire take priority over starting work. The resulting damage depends on the surviving supports. On Frostpass the attackers reserve their tool charge during the final 35% of the tank approach, the last third of the round and the depot assault.

Bots caught between rubble and cover check their footing and try a short local route. On an upper floor they seek an intact ladder. If the descent is gone, they can change firing position without walking off the edge.

In class-based modes, bots switch between the knife, primary and sidearm, reload during lulls and use grenades and class equipment when conditions allow. Soldiers can select the mortar. Scouts seek uniforms, crouch to take them and hold their fire while disguised. Other bots drop existing targets as soon as the uniform changes. They check visible obstructions and nearby teammates before committing to an action. Engineers and scouts can open blocked routes. Bots avoid fire, give way to teammates and react to visible threats near the objective.

### Gameplay references

The [original multiplayer manual](https://etmanual.wolffiles.eu/en/Manual/html/manual.html) describes team roles, pickup eligibility, reinforcement choices and the main formats. The published game sources clarify [helmet protection](https://github.com/id-Software/Enemy-Territory/blob/master/src/game/g_combat.c#L1352-L1408), [team health](https://github.com/id-Software/Enemy-Territory/blob/master/src/game/g_client.c#L1111-L1127), [revival](https://github.com/id-Software/Enemy-Territory/blob/master/src/game/g_weapon.c#L416-L463) and [skill thresholds](https://github.com/id-Software/Enemy-Territory/blob/master/src/game/bg_misc.c#L87-L94). Voxel Territory uses its own implementation, loadouts, objective timings, bot decisions and map layouts. The desktop app runs its local matches independently. The [dedicated server](https://github.com/antibyte/voxel-territory-server) runs the shared rules for online matches.

## Local data and sound

The browser stores settings, total rounds, wins, eliminations, revives, medals and one campaign checkpoint in IndexedDB under `aurago.voxel-territory`. The checkpoint identifies the mission, team, team size, role and seven XP tracks at entry. Resuming restores the saved team size even if the menu preference changed. Checkpoints saved before team size was recorded use eight per team. Earlier five-track saves retain those values and start both shared tracks at zero. Resume restarts that mission. A completed mission advances the checkpoint even on a loss. Starting a new campaign replaces it. Single maps leave it intact. If storage is unavailable, the current game still runs. Clearing this origin's database removes the saved profile.

The **Die letzte Wache** button beside Settings switches menu music on and off.
In a new browser tab, click the button to start playback. The full 3-minute,
21-second theme repeats after a short pause and fades out on deployment. Changing
maps or classes keeps the same playback position. At the end of a match you hear
your team's result over the radio. Spectators hear the report for the bot they
follow, or the winners in free flight. The winning team's 15-second theme starts
after the report. **Break of Dawn** plays for the Allies and **Iron and Snow**
for the Axis. A draw ends in silence.

An armed charge ticks quietly within 5.5 metres. The pistol, carbine, submachine gun, scoped rifle and machine gun have individual reload recordings. Their three phases follow the reload speed and stop on interruption. You hear your own ratchet, saw and hammer during repairs. Nearby repairs are audible within 13 metres, with priority for the clearest sound. These effects follow the listener in spectator mode.

Each map has a stereo soundscape. Listen for harbour water, the distant railway
or the wind in the pass. Fire, aircraft and vehicle engines follow the camera.
The Allies' submachine gun has the deeper Thompson sound. The Axis use the
sharper MP 40. Pistols use the Luger sound, the carbine and scoped rifle
share the K43 sound, and both machine guns use the MG 42. The same sounds
follow each shooter in spectator mode. Distant shots have dedicated audio
channels and fade out between 60 and 90 metres. A hit on an intact helmet
makes a brief metallic sound. When a bullet hits your uniform, a short hiss
leads into the snap of fabric. Five recordings play in shuffled order without
immediate repeats. Only the player hears a close miss. A round passing within
half a metre of your head plays one of five directional whizzes in place of
the usual body pass. The struck limb and the camera react together without
shifting your aim.

Bullet strikes on masonry, wood and metal have six variations each. You hear
them at full strength within 2.5 metres. They fade to silence at ten metres.
Glass, soil, snow, water and tank armour have five variations each. A chipped
pane makes a short tick. Breaking glass rings longer. Nearby fires crackle.

Nearby explosions use a [demolition recording](https://freesound.org/people/sidohzen/sounds/165808/) with outdoor reports, thunder and stone. Hand grenades explode three seconds after release, even in midair. They bounce off walls and rattle on hard ground. On earth, sand or snow they land with a muted thud and settle sooner. Smoke grenades still rattle on landing. The mortar has a separate launch sound and a shorter, heavier impact. Mines retain their shorter crack. Smoke grenades hiss at their landing point as the cloud builds. Larger blasts retain the longer rolling tail. A building's
final impact follows the actual landing of its rubble.

Each explosion briefly lights nearby surfaces. Airstrikes also cast a warm flash across the street and skyline. A strong blast nearby briefly shakes the view and dislodges small flakes of plaster from surviving ceilings. Reduced motion disables the shake, plaster and broad flash and dims the local light. A low thump marks a pressure wave hitting your character or the person you are following. Listen for the crack of a tree trunk before the branches land and a soft swish when a medic or field ops throws a pack.

Distant explosions, short bursts of gunfire and propeller aircraft occasionally drift through the outdoor soundscape. Each has two recordings. Aircraft cross the stereo field and the direction follows the camera. Entering buildings or tunnels softens the distant sounds.

Tiny blood voxels trickle from a hit and follow the affected body part as a character falls or crawls. Healing and revival clear the marks. Reduced motion keeps the spreading stain and omits the moving drop.

Walking introduces a slight roll and head movement, increasing at a sprint. Your first-person view and the soldier you follow as a spectator share the hit reaction and 300 ms red edge pulse. The free camera stays steady. Body hits rotate through three short thuds. Only the player hears a close miss within half a metre.

Visible bodies and settled fragments can remain after the simulation releases them. Turning away frees them. Picking up a pack still removes it immediately. An expired pack leaves an empty pouch until it leaves the frame.

While waiting for a medic, you and nearby bots may occasionally gasp or cry out. Each team shuffles twenty male performances. Sixteen cries and whimpers are shared. Two pleas for help and two choking sounds are specific to each team. Only one voice plays at a time within 23 metres of the listener. The first call can come about 1.55 to 3 seconds after the soldier goes down. Close calls take priority. Distant calls leave longer pauses between them. The sound follows the character as you move or switch cameras and fades on revival or death. The volume drops slightly at distances under three metres.

An available opposing bot within five metres can hear a cry and turn towards it. Only one bot responds. It needs a clear view and walks up before using a randomly chosen knife or pistol. A successful action ends the revive window without adding another kill. Smoke, displacement or a timely revival can interrupt the approach. Local audio settings and the spectator camera have no effect on these decisions.

The Allies speak English and the Axis speak German. A chat area shows up to three recent radio messages in your selected language with the speaker's name. Tunnel dialogue and nearby grenade warnings appear as centred subtitles. Captions work even at zero volume. Nearby soldiers shout grenade warnings in four different voices per side. You hear all four in random order before any repeats. Headquarters interrupts routine traffic when 30 seconds remain. If the mission ends early, you hear the result immediately. The warning, victory and defeat each have five male performances per language. When a player or bot successfully calls in an airstrike, their team hears one of three warnings during the ten-second approach. The other 19 tactical messages each have four recordings. The radio cycles through every recording of a message before repeating it. A narrow handset filter, a switch click and a burst of static mark the transmission. The static recedes under the words. The rest of the mix drops briefly during a call. A team reports a contact at most once every 35 seconds, after at least 12 seconds without another sighting. Renewing a mark still updates the map. Each side also has twenty-five occasional remarks. The first can play after 55–95 seconds. Each one leaves at least 85 seconds before the next, and a tactical call can interrupt it.

Near the middle of the crypt and the factory maze, listen for a nearby bot speaking without a handset. Each route has six possible lines in each language, including one specific to that tunnel.

In both underground routes and the Frostpass mountain tunnels, bots interrupt their march to defend the passage. They fall back to a recess, step out of cover to shoot or crouch to one side in a straight corridor. Tank escorts look for cover close to the vehicle. Bots resume their route after 4.2 seconds without sight of an opponent, or after 0.45 seconds if they see the last opponent fall. Listen for six combat taunts per side, traded in German and English by nearby fighters. A speaker can finish a line after breaking eye contact or leaving the tunnel. A radio call lowers the voice while the message plays.

The sound of a passing rocket follows its flight. A smoke canister hisses at the landing point. Listen for falling plaster, bullet impacts on different materials, cartridge cases, ladder rungs, clothing and heavy breathing after a sprint. Equipment, first aid, engineering work and the command map have separate cues. Tank tracks and wagon wheels follow the vehicle and fade when it stops.

The wooden radios on sideboards play local music within three metres. Listen for an oud and violin in North Africa, a dance orchestra in the Rhineland and a Ländler in the Alps. Each broadcast lasts 30 seconds and repeats. Shoot the set or bring down its support to silence it.

At a command post you can hear radio static, tuning whistles and Morse signals even before capture. The ten-second loop fades out between two and four metres.

A bullet through the glass of an electric lamp breaks it. A blast within three metres can do the same if the lamp is exposed. Glass flies, the light goes out and the damaged fitting stays dark for the round.

All 507 audio files play locally. The Panzerfaust plays a shoulder launch recording at the muzzle and a separate explosion at the impact point. Hand grenades use two landing sounds and four explosion recordings. The game plays each recording once in random order at its original speed, then reshuffles without repeating the last sound. You hear the mortar round slide down the tube before the flash and kick. The mortar and Panzerfaust each shuffle five distinct impact sounds. The smoke grenade uses [Gas Grenade](https://pixabay.com/sound-effects/film-special-effects-gas-grenade-95255/) from Pixabay.

Building collapses cycle through five shuffled recordings. Glass breaks as the structure gives way and the landing accent follows the actual impact. Both machine guns use the same MG 42 report with a short crack and a softer high-frequency tail.

OpenAI Sound supplied five firearm reports, five collapse recordings, ten ordnance impacts, the mortar launch, five weapon reloads and 43 bullet sounds across eight banks. The collapse mixes also use CC0 stone impacts. Ten more effects use CC0 recordings. The game uses 456 mixes from 455 ElevenLabs recordings, including 30 closing calls, 48 urgent orders for damaged vehicles and armed depot charges, the eight grenade warnings, other voices and score. The source catalog is `assets/voxel-territory/soundtrack.json`. The maps, voxel figures and mission layouts are original. No commercial game content or external data files are needed.

## Build and verification

Use the repository's locked npm install. The game has its own Three.js module and simulation worker. Rebuild the desktop main bundle when changing registration or routing. The source and runtime asset contracts live in the three Voxel Territory `AGENTS.md` guides.

```sh
npm run build:voxel-territory
npm run test:voxel-territory
node scripts/test-voxel-territory.mjs 100
node scripts/test-voxel-territory.mjs 1 16
go test ./internal/desktop -run TestBuiltinVoxelTerritoryApp
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVoxelTerritoryBrowser -count=1 -v
```

Only changes to `scripts/voxel-territory-physics.rs` require Rust. With Rust 1.96.0 and the `wasm32-unknown-unknown` target installed, run `node scripts/build-voxel-territory-physics.mjs --compile-physics` before rebuilding the game. Commit the regenerated `physics-data.js` with the Rust source and both bundles. The regular build verifies the embedded module without downloading a compiler.

Use `node scripts/test-voxel-territory-physics.mjs --bench-physics` to compare JavaScript and WebAssembly on Frostpass. It reports the median of nine paired runs after warm-up for navigation and structural connections. These CPU timings exclude rendering.

The first argument selects the number of matches per site. The optional second argument selects team size. Use `1 16` for one complete 16v16 match per site. The long run plays 100 seeded, all-bot matches per site. The balance check accepts 35–65% attacker wins on each map. This measures bot matches only. It also reports how many rounds saw each weapon category used by bots and checks coverage across the full sample. The movement check counts bot updates with at least three consecutive reversals of movement or heading at 30 Hz and reports the longest uninterrupted climb in seconds. The short check exercises hit zones, casualty clocks, respawn and observer cameras, bot frame interpolation, planted soles, step timing, pivots, ramps, jumps, recoveries, crowded destinations, moving cover, smoke expiry and visibility, fire damage and occlusion, equipment decisions, window and wall damage, pickup eligibility, class progression, mode transitions, convoy service, the Frostpass escort and depot, routing, ladder traversal, deterministic replay, figure data and locale parity.

`node scripts/test-voxel-territory.mjs` also runs `scripts/test-voxel-territory-rays.mjs`, the CPU check of the ray-traced level. It compares the box grid, the far tree, the light tiles and the ray traversal with a brute-force search, before and after cuts. It needs no GPU.

Set `AURAGO_VT_SMOOTHING=1`, `AURAGO_VT_COMIC=1` or both to test the selected effects and saved preferences.

The default browser test exercises WebGL 2. Add `AURAGO_VT_WEBGPU=1` to require native WebGPU, check the smoke volumes and simulate losing the device during a match. The hardware test also moves the camera past overlapping panels. At 40 and 160 metres the front panel must hide the rear one. When they coincide, the panel drawn last must stay visible. A second check views overlapping translucent panes from both sides and measures which tint dominates the centre pixel. Combine it with `AURAGO_VT_PREVIEW=1` to check the offline file too.

Set `AURAGO_VT_SURVEY=1` for screenshots, `AURAGO_VT_POINTER=1` for a native pointer-lock cycle and `AURAGO_VT_BENCHMARK=1` for a ten-second sample at 1920×1080 with GPU acceleration permitted, followed by four seconds inside a smoke screen. If the empty-browser baseline is refresh-limited, add `AURAGO_VT_UNCAPPED=1` to benchmark without the browser's frame limiter and GPU VSync. Inspect the logged renderer, drawing-buffer size, active level, render scale and frame intervals. The WebGPU benchmark counts completed submissions. After this sample the test deliberately slows frame callbacks to verify downshifting and the pause-screen readout. A short browser sample does not establish sustained performance on another GPU. Verify the 50 FPS target in a full match on the intended hardware.

Set `AURAGO_VT_FULL_THEME=1` to let the browser test play through the full title before exercising the music button and deploying.

Run the usual assetpack and version-bound backend build before installing. The built-in app needs no configuration switch. Package changes must keep the web asset verification path intact.
