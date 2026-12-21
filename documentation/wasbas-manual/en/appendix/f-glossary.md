---
id: glossary
title: Glossary
summary: The terms of the handbook, each with a short definition and the place that explains it.
---

This glossary lists the terms that the handbook introduces in italics, and a few words that a beginner may look up. Each entry gives a short definition and the place where the handbook explains the term in full.

## 0–9

**3D world.** The space in which a 3D program places its shapes, lights and cameras. X and Z run along the ground, and Y is the height. [[RenderWorld]] draws what a camera sees. See [[3d-scenes]] and [[RenderWorld]].

## A

**Access level.** The setting of a class member that says where code may use it. The handbook describes the three levels in its chapter on classes. See [[classes]].

**Accumulator.** A variable that collects a result pass by pass, such as a running total. See [[loops]].

**AI model.** A pinned model file that an AI procedure uses. WasBas uses three models: needle3 for understanding, extraction and embeddings, whistle for transcription and mirage for description. See [[ai-models]].

**Alpha.** The transparency of later drawing, where 0 is fully transparent and 1 is fully opaque. See [[drawing-commands]] and [[SetAlpha]].

**Argument.** The value that a caller passes to a procedure for one of its parameters. An argument can be a variable, a literal or an expression. See [[procedures]] and [[Call]].

**Arithmetic operators.** The symbols that calculate with numbers, such as the plus sign and the minus sign. See [[variables]] and [[operators]].

**Array.** A numbered row of values of one type. Each value is an element, and the number that you write in parentheses after the name is its index. See [[arrays]], [[Dim]] and [[ReDim]].

**Assignment.** A statement that stores a value in a variable. The equals sign in an assignment does not compare two values. See [[decisions]] and [[Let]].

**Auto-property.** A property that stores its value like a field, so it needs no Get or Set code. See [[classes]] and [[Property]].

## B

**Banker's rounding.** The rule that rounds a number lying exactly halfway between two whole numbers to the even one. It keeps the totals of many rounded values from drifting up or down. See [[math]], [[CInt]] and [[CLng]].

**Base class.** The class that another class inherits from. See [[inheritance]] and [[Inherits]].

**Bloom.** A glow around the very bright parts of the 3D picture, such as a sun disc or a gleam on metal. See [[3d-look]] and [[WorldBloom]].

**Body.** The statements between For and Next, which run once in each pass of the loop. See [[loops]] and [[For]].

**Body (physics).** The part of an entity that the physics engine moves. A body is dynamic, static or kinematic, and each [[PhysicsStep]] moves the bodies by the laws of motion. See [[physics]] and [[AddBody]].

**Boolean.** A type whose values are True and False. Conditions are tests that give a Boolean result. See [[types]] and [[Boolean]].

**Branch.** One of the two parts of an If statement. Exactly one branch runs, and the program continues after End If. See [[decisions]] and [[If]].

**Build profile.** The setting that chooses how the program is built. The profiles are Debug, IDE and Release, and the choice changes the build, not what the program prints. See [[ide]] and [[performance]].

## C

**Callback.** A function value that a procedure receives as a parameter and calls, so that the caller decides what happens. See [[lambdas]].

**Callback slot.** A field of a `Sub` type in a class. It holds a callback that the class calls when one is set, and the class does nothing while the field is `Nothing`. See [[lambdas]].

**Callout.** A box beside the text that gives a short note. The handbook has four kinds of callout: TIP, NOTE, WARNING and QBASIC. See [[welcome]].

**Camera.** The part of the graphics that maps a point of the world to a pixel of the graphics screen. The camera lets the world be larger than the screen. See [[camera]] and [[Camera]].

**Captured variable.** A local variable or parameter of a procedure that a lambda uses. It lives on for as long as a lambda refers to it, and the procedure and its lambdas share the one variable. See [[lambdas]].

**Cast.** The conversion of an object from a base class type to a derived class type. WasBas offers three casts: [[CType]], [[DirectCast]] and [[TryCast]]. See [[inheritance]].

**Character.** One code unit of the UTF-16 encoding. Most characters take one code unit, and a character outside the first 65,536 codes takes two. See [[strings]], [[Asc]] and [[Chr]].

**Class.** A plan for objects. It describes the fields that each object holds and the methods that work on them. See [[classes]] and [[Class]].

**Closure.** A lambda that uses a local variable of the procedure in which it was written, and so keeps that variable alive. See [[lambdas]].

**Code unit.** The unit of the UTF-16 encoding in which WasBas counts text. The size of a string is counted in code units. See [[strings]] and [[types]].

**Collection.** A group of values that a class holds and gives operations on. WasBas ships several collections in its prelude, such as [[List]], [[Map]], [[Set]], [[Queue]] and [[Stack]]. See [[collections]].

**Collider.** The simple shape, such as a box or a ball, that the physics engine uses for a body. It is made from the shape of the entity's meshes when the body is added. See [[physics]] and [[AddBody]].

**Comment.** Text that explains the program to the reader. A comment starts with an apostrophe. See [[ide]].

**Comparison function.** The function that [[List.Sort]] takes. It receives two items and returns an Integer that tells their order. See [[collections]].

**Compile error.** An error that the compiler finds before the program starts. Its code has the form WB followed by four digits, such as WB1010. See [[errors]] and [[compile-errors]].

**Condition.** A test that is True or False and decides which branch runs. You write a condition with comparisons, and combine conditions with And, Or and Not. See [[decisions]] and [[If]].

**Consent bar.** The bar above a program that asks the player to allow the microphone or the camera, with the buttons Allow and Deny. Deny holds for the current run, and only the player can turn the device on again from the toolbar. See [[microphone-camera]].

**Constant.** A named value that is declared with [[Const]] and cannot be changed. See [[variables]] and [[Const]].

**Constructor.** The Sub New of a class. WasBas runs it once for every New, after the object exists. See [[classes]] and [[New]].

**Contact.** A pair of bodies that began to touch during the last physics step. See [[physics]] and [[CollisionCount]].

**Counter.** The numeric variable of a For loop, which holds the current value of the loop. See [[loops]] and [[For]].

**Cross-reference.** A name in the text that you can look up. In the handbook a cross-reference is a link. See [[welcome]].

## D

**Default property.** A parameterized property that a class names as its default property. See [[classes]] and [[Property]].

**Default value.** The value that a new variable starts with. The default depends on the type of the variable. See [[variables]] and [[types]].

**Derived class.** A class that inherits from a base class, and states only what it adds or changes. See [[inheritance]] and [[Inherits]].

**Diagnostic.** A message from the checker about a problem in the program. A diagnostic has a severity, a code and a message. See [[compile-errors]].

**Dialect.** A version of a language with its own details. WasBas is a dialect of BASIC. See [[welcome]].

**Dimension.** The word that gives the statement [[Dim]] its name. Dim creates a variable, and the name is short for dimension. See [[variables]] and [[Dim]].

## E

**Embedding.** A list of numbers that stands for the meaning of a text, made by [[Embed]]. Similar texts give similar lists, and [[Similarity]] compares two of them. See [[ai-models]].

**Emitter.** The source of 2D particles, made by [[CreateParticles]] or [[ParticlePreset]]. It sends out particles at a rate or in bursts and keeps them until they die. An Integer handle names it. See [[particles]].

**Endless loop.** A loop whose condition never changes, so the loop never ends. See [[loops]], [[Do]] and [[While]].

**Entity.** A thing in a 3D world, such as a camera, a light, a shape, a loaded model or an invisible point that holds other entities. An Integer handle names it. See [[3d-scenes]] and [[Entity]].

**Entry file.** The file that starts a project, named in the project's settings file. See [[ide]] and [[modules]].

**Entry module.** The module whose statements run when the program starts. It is usually called main.bas. See [[modules]].

**Enumeration.** A named set of values, declared with [[Enum]], such as Low, Medium and High. A program can then write the name instead of a bare number. See [[enums-operators]] and [[Enum]].

**Event.** Something that happens at one moment, such as a key press. A held key is a state, and a key press is an event. See [[input-devices]] and [[KeyHit]].

**Example.** A short program with a title and a box around the code. An example that prints anything is followed by an output block. See [[welcome]].

**Exception.** An error object that a program raises on purpose with [[Throw]], or a runtime error that a program catches with [[Try]]. See [[errors]] and [[exceptions]].

**Expression.** A combination of values, variables and operators that WasBas works out to one value. See [[operators]] and [[variables]].

## F

**Field.** A named part of a user-defined type or of a class, which holds data. See [[user-types]], [[classes]] and [[Type]].

**Field of view.** The angle that a camera sees from the bottom to the top of the picture, in degrees. A small angle zooms in. See [[3d-scenes]] and [[CameraFOV]].

**Fixed step.** An update that runs at a fixed rate, so that a game plays at the same speed on every display. See [[complete-game]] and [[FixedStep]].

**Frame.** One pass of the game loop. In each frame the program clears the screen and draws the picture for that moment. See [[moving-pictures]] and [[Flip]].

**Fuel check.** A counter that the compiled code updates at each loop pass and at each entry into a recursive procedure. When the counter runs out, the program stops with a limit error. See [[performance]].

**Function type.** The type of a function value. It says how many parameters the function takes and what it returns, and it is written as Function(T1, T2) As R or as Sub(T1, T2). See [[lambdas]] and [[Function]].

## G

**Game loop.** The loop that runs one frame after another, and that keeps a game going. See [[moving-pictures]].

**Generic.** A class or procedure that states a job once and leaves the type open. The compiler gives the open type a real type when the code uses it. See [[generics]].

**Graphics screen.** The picture on which a program draws, and whose size you choose with [[Screen]]. See [[screen]].

## H

**Handle.** An Integer that names an image, a sound, an entity or a texture. For example, [[LoadImage]] returns the handle of an image, and [[CreateCube]] the handle of an entity. See [[images]] and [[3d-scenes]].

**Hash.** The computation of a number from a key, which a [[Map]] or a [[Set]] uses to find the place where the key is stored. See [[collections]].

**Headers only.** The form of the members of an interface. A member has a name and its parameters and type, but no code. See [[interfaces]] and [[Interface]].

**Held function.** A function that tells you whether a key or a button is down right now, such as [[KeyDown]]. It returns True for every frame while the key stays down. See [[input-devices]].

**Hit function.** A function that tells you whether a key or a button has been pressed since you last asked, such as [[KeyHit]]. It returns True once for each press. See [[input-devices]].

## I

**IDE.** The window in which you write, check, run and save WasBas programs. IDE stands for integrated development environment. See [[ide]].

**Image.** A rectangle of pixels that lives in memory. You draw it on the graphics screen with [[DrawImage]]. See [[images]].

**Implements.** The promise that a class makes when it implements an interface: to have every member of that interface. See [[interfaces]] and [[Implements]].

**Inheritance.** The way that one class takes over the fields, methods and properties of another class. See [[inheritance]] and [[Inherits]].

**Instance.** An object that you make from a class. See [[classes]] and [[New]].

**Interface.** A list of members, such as methods and properties, without any code. It says what an object can do. See [[interfaces]] and [[Interface]].

**Item.** In a syntax box, the placeholder for one entry of a list, such as one value of a DATA statement. The three dots after an item mean that more items may follow. See [[welcome]] and [[data]].

## K

**Key code.** An Integer that names one key. WasBas has one constant for each key on its key table, such as [[KEY_LEFT]]. See [[input-devices]].

**Keyword.** A word that WasBas gives a fixed meaning, such as [[Dim]] or [[Print]]. In a syntax box, the word keyword is a placeholder for such a word. See [[welcome]].

## L

**Lambda.** A function that has no name and is written where it is needed. A lambda is a value, so you can store it, pass it and return it. See [[lambdas]].

**Listener.** The entity whose place and direction decide how the positional voices sound. It is the camera unless the program chooses another entity. See [[3d-sound]] and [[SoundListener]].

**Literal.** A value that you write directly in the program, such as 5 or a text in quotation marks. Its type comes from its form. See [[types]].

**Loop.** A group of statements that the program repeats. WasBas has loops such as [[For]], [[Do]] and [[While]]. See [[loops]].

## M

**Material.** The description of how a surface looks: its colour, metalness, roughness, glow and transparency. Several entities can share one material. See [[3d-look]] and [[Material]].

**Method.** A procedure that belongs to a class and works on the data of its objects. See [[classes]].

**Module.** One file of a program. A program can be spread over several modules. See [[modules]] and [[Import]].

**MustInherit.** The marker of an abstract class. You cannot create an object from it, and each class that inherits from it must supply the members marked MustOverride. See [[inheritance]].

## N

**Names kept.** The property of a compiled module that carries the names of procedures and variables, so that the debugger can show them. See [[performance]].

**Nested loop.** A loop inside the body of another loop. See [[loops]].

**Number.** In a DATA statement, a number literal with an optional plus or minus sign in front. See [[data]] and [[Data]].

## O

**Off-by-one error.** A mistake in which a loop runs one pass too many or one pass too few. See [[loops]].

**On-device.** Run on the device of the player, without a server in between. A browser runs the AI models of a program this way, while an agent run runs them in the engine of the AuraGo server. See [[ai-models]].

**Operator.** A symbol that combines values, such as the plus sign. A class or a user-defined type can also get its own operators, which are procedures. See [[variables]], [[operators]] and [[enums-operators]].

**Output block.** The box below an example that shows exactly what the program prints, character for character. See [[welcome]].

**Override.** The replacement of a method of the base class by a method of the derived class. The base method is marked Overridable, and the derived method is marked Overrides. See [[inheritance]].

## P

**Pad.** A gamepad. WasBas can read up to four pads, which are numbered 1 to 4, and each pad has buttons and sticks. See [[input-devices]] and [[JoyCount]].

**Particle.** A small dot, streak or image that an emitter sends out, for sparks, smoke or rain. Each particle lives for a set time and then fades out. 2D particles come from [[CreateParticles]]; see [[particles]]. 3D particles come from [[CreateEmitter]]; see [[3d-look]].

**Pass.** One run through the body of a loop. See [[loops]].

**Picking.** Finding the entity under a point of the screen, such as the mouse. See [[physics]] and [[CameraPick]].

**Pitch.** The angle that raises or lowers the front of an entity. It turns the entity about the X axis. See [[3d-scenes]] and [[RotateEntity]].

**Pixel.** One of the small dots that a picture is made of. WasBas lets you set each pixel with [[SetPixel]]. See [[drawing]].

**Point cloud.** A set of fixed dots, such as stars, that move with their entity. See [[3d-look]] and [[CreatePoints]].

**Positional voice.** A sound that plays from the place of an entity and follows it. It gets quieter with the distance from the listener. See [[3d-sound]] and [[EmitSound]].

**Precedence.** The fixed order in which the operators of an expression are worked out. See [[variables]] and [[operators]].

**Prelude.** The set of modules that the language provides without any file of your own. See [[modules]] and [[collections]].

**Preview.** An example opened in memory. In a writable workspace, use **Save as project** to keep changes. See [[ide]].

**Print zone.** A column block that is 14 columns wide. A comma between two items in [[Print]] moves the second item to the next print zone. See [[first-program]].

**Procedure.** A named block of statements that you can call from several places in a program. A [[Sub]] does a job and returns nothing, and a [[Function]] gives back a value. See [[procedures]].

**Program.** A list of statements that the computer carries out. See [[welcome]].

**Project.** A folder of WasBas files. The IDE keeps every project in a folder called WasBas. See [[ide]].

**Prompt.** The text in quotation marks that [[Input]] shows before it waits for an answer. The prompt is optional. See [[input]].

**Property.** A member that looks like a field from outside and runs code when it is read or written. A full property has a Get accessor and a Set accessor. See [[classes]] and [[Property]].

## R

**Reference.** The value that a variable of a class type holds. It refers to an object and is not the object itself, and a variable with no New refers to [[Nothing]]. See [[classes]].

**Roll.** The angle that tilts an entity to the side. It turns the entity about the Z axis. See [[3d-scenes]] and [[RotateEntity]].

**Runner.** The pane of the IDE that shows the text screen and the graphics screen of a running program. See [[ide]].

**Runtime error.** An error that happens while the program runs. The program stops at the line where the error happens. See [[errors]] and [[runtime-errors]].

## S

**Seed.** The number that starts a random sequence. The same seed always gives the same sequence. See [[math]] and [[Randomize]].

**Sentinel.** A special value that means no more data, and that a loop reads to stop. See [[loops]].

**Single-file project.** A .bas file that is outside a WasBas project folder and opens on its own. See [[ide]].

**Sound effect.** A sound file that the project keeps in its assets folder. You load it with [[LoadSound]] and play it with [[PlaySound]]. See [[sound]].

**Sprite sheet.** An image whose cells are numbered from 0. [[DrawSprite]] draws one of the cells. See [[screen]] and [[images]].

**Stable.** A sort that keeps the order of items that compare as equal. [[List.Sort]] is stable. See [[collections]].

**State.** The condition of a device at the moment you ask, such as a key that is held down. See [[input-devices]].

**Statement.** An instruction of a program. Most statements start with a word that tells the computer what to do. See [[first-program]].

**String.** A piece of text. WasBas prints a string exactly as you wrote it. See [[strings]] and [[String]].

**Surrogate pair.** The two code units that together make one character outside the first 65,536 codes. See [[strings]].

**Syntax box.** The box that shows the form of a statement. A syntax box is not a program and is never run. See [[welcome]].

## T

**Target.** The place where a lambda gets its types from, such as a variable declaration with a function type. See [[lambdas]].

**Text screen.** The screen on which the program prints text. It has 25 rows and 80 columns. See [[ide]] and [[Print]].

**Texture.** A picture on the faces of a shape. Textures have their own handles, apart from the entities. See [[3d-look]] and [[LoadTexture]].

**Tone.** A sound that the program makes itself with [[Beep]] or [[Sound]], at a given pitch and for a given time. See [[sound]].

**Touch.** One finger on a touch screen. [[TouchCount]] returns the number of fingers. See [[input-devices]].

**Transcript.** The result of [[Transcribe]]: the text of a recording, its language and its words, each with its start, its end and its probability. See [[ai-models]] and [[Transcript]].

**Type.** The kind of value that a variable may hold, and the amount of memory that the variable needs. See [[variables]], [[types]] and [[Type]].

**Type parameter.** The name, such as T, that a generic class or procedure writes after its name in the form (Of T). See [[generics]].

## U

**User-defined type.** A type that groups several fields under one name. You declare it with [[Type]] and End Type. See [[user-types]].

## V

**Variable.** A place in memory that a program can keep a value in and find again. A variable has a name, a type and a current value. See [[variables]] and [[Dim]].

**Virtual clock.** The clock of the program's time. It starts at 0, moves only when the program calls [[Sleep]] or [[Flip]], and gives the same numbers on every run. See [[time]].

## W

**WebAssembly.** The compact code format into which WasBas turns your program. See [[welcome]].

**World.** The coordinate space of a game. Each coordinate is a point of the world, and the camera maps it to a pixel. See [[camera]].

## Y

**Yaw.** The angle that turns an entity to the left or the right. It turns the entity about the Y axis, and a positive yaw turns it to the left, seen from above. See [[3d-scenes]] and [[TurnEntity]].

## Z

**Zone.** An area that acts on the 2D particles of every emitter: a wind, an attractor, a ground or a wall. An Integer handle names it. See [[particles]] and [[ParticleWind]].

**Zoom.** The scale of the camera. 1 is normal, 2 makes everything twice as large, and 0.5 halves it. See [[camera]] and [[Camera]].
