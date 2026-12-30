/**
 * Kapitel 0 · Boarding abgeschlossen: every line of the chapter, and the order they come in.
 *
 * `K0` holds the lines by name (the chapter code plays them from here). `SCREENPLAY` puts the
 * same lines in reading order with stage directions; docs/SCRIPT_KAPITEL0.md is generated from
 * it (`npm run script`), and a unit test checks that the two agree and that the writing rules
 * hold (see docs/STORY.md, "How the dialogue is written").
 *
 * R-3MI, ICH, T-R0LL1 and the captain speak German. V-TGM speaks English, always with the
 * German subtitle. `note` is ICH looking back (a caption).
 */
export type Speaker = 'ich' | 'r3mi' | 'vtgm' | 'troll' | 'pa' | 'note';

export interface Say {
  who: Speaker;
  /** German: the line itself, or for V-TGM the subtitle. */
  de: string;
  /** English (V-TGM only): what she says. */
  en?: string;
  /** Who is on the cabin speakers (announcements only). */
  label?: string;
}

const I = (de: string): Say => ({ who: 'ich', de });
const R = (de: string): Say => ({ who: 'r3mi', de });
const V = (en: string, de: string): Say => ({ who: 'vtgm', en, de });
const T = (de: string): Say => ({ who: 'troll', de });
const N = (de: string): Say => ({ who: 'note', de });
const PA = (de: string, label = 'KAPITÄN'): Say => ({ who: 'pa', de, label });

export const K0 = {
  board: {
    pass: T('Guten Abend. Ihre Bordkarte, bitte.'),
    name: T('Flug 303, Sitz 15C. Name: „ICH“. Ist das Ihr vollständiger Name?'),
    system: I('So hat man mich mal in einer Anlage eingetragen. Seitdem steht das überall.'),
    risk: T('Verwechslungsgefahr?'),
    none: I('Keine.'),
    welcome: T('Dann willkommen an Bord, ICH. Sie sind der letzte Passagier. Ihre Begleitung in Reihe 14 hat siebenmal nach Ihnen gefragt. Der Große.'),
    pa1: PA('Guten Abend, meine Damen und Herren, hier spricht Ihr Kapitän. Willkommen an Bord von Flug 303.'),
    pa2: PA('Das Boarding ist abgeschlossen. Leider haben wir noch keine Startfreigabe.'),
    pa3: PA('Wir bleiben deshalb bis auf Weiteres in unserer Warteposition. Machen Sie es sich bequem.'),
  },
  way: {
    coffee: I('Die Kaffeemaschine läuft schon. Wo es Kaffee gibt, kann nicht viel schiefgehen. Dachte ich.'),
    window: I('Draußen regnet es. Die Tropfen laufen schnurgerade die Scheibe herunter. Am Gate gegenüber blinkt ein Getränkeautomat.'),
    sleeper: I('Der schläft schon, mit der Decke über dem Kopf. Dabei sind wir noch nicht einmal losgerollt.'),
    trolley: T('Ihr Platz ist 15C. Immer geradeaus, an dem Großen vorbei.'),
  },
  reunion: {
    there: R('ICH! Da bist du ja! V-TGM, guck, wer es noch geschafft hat!'),
    saw: V('I saw him. He is the only passenger who checks every row number twice.', 'Ich habe ihn gesehen. Er ist der einzige Passagier, der jede Reihennummer zweimal prüft.'),
    wait: R('Ich habe extra Bescheid gesagt, dass das Flugzeug auf dich warten soll!'),
    trolley: V('He said it to the drinks trolley. The trolley did not answer.', 'Er hat es dem Getränkewagen gesagt. Der Wagen hat nicht geantwortet.'),
    nodded: R('Er hat GENICKT!'),
    sill: V('It rolled over a door sill.', 'Er ist über eine Türschwelle gerollt.'),
    q1: I('Schön, euch zu sehen.'),
    a1r: R('Und dich erst! Ein Betriebsausflug ohne dich wäre ja bloß ein Ausflug. Dann wären wir nur zwei, die irgendwo hinfliegen.'),
    a1v: V('We are glad you came. He has said so eleven times since check-in. I agree with all eleven.', 'Wir freuen uns, dass du mitkommst. Er hat das seit dem Check-in elfmal gesagt. Ich stimme allen elf Malen zu.'),
    q2: I('Wohin fliegen wir eigentlich?'),
    a2r: R('Ans MEER! Betriebsausflug! Ich habe alles gebucht. Acht Stunden Flug, und dann gibt es Sand, so weit man gucken kann.'),
    a2v: V('Sand gets into the joints. I am coming anyway.', 'Sand kommt in die Gelenke. Ich komme trotzdem mit.'),
    q3: I('Was ist mit deinem Sitz, R-3MI?'),
    a3r: R('Gar nichts! Der Sitz und ich lernen uns nur gerade kennen.'),
    a3v: V('He has been looking at that seat for six minutes. The seat is winning.', 'Er sieht diesen Sitz seit sechs Minuten an. Der Sitz gewinnt.'),
    coin: R('Und stell dir vor: Der Automat am Gate hat meine Münze gefressen! Zwei Euro! Ich wollte nur eine Waldmeisterbrause. Die Münze steckt noch im Schlitz, man kann sie von hier aus SEHEN.'),
    complaint: V('He has filed a complaint. With the machine.', 'Er hat Beschwerde eingelegt. Beim Automaten.'),
  },
  seat: {
    pa: PA('Meine Damen und Herren, bitte nehmen Sie jetzt Ihre Plätze ein und schnallen Sie sich an.', 'T-R0LL1'),
    love: R('Ich LIEBE Fliegen. Habe ich das schon gesagt? Man sitzt einfach da, und trotzdem kommt man an.'),
    thirteen: V('Row thirteen. Nobody else wanted it. I do not see why.', 'Reihe dreizehn. Die wollte sonst niemand. Ich verstehe nicht, warum.'),
    goFirst: R('Geh du zuerst durch, ICH, du sitzt hinter mir. Ich mache mich ganz schmal.'),
    bin: R('Das war das Gepäckfach. Es hat angefangen.'),
    built: R('Dieser Sitz ist für jemanden gebaut, der an der Hüfte aufhört.'),
    measured: V('You measured this seat on the website. You said it would fit.', 'Du hast diesen Sitz auf der Website nachgemessen. Du hast gesagt, er passt.'),
    fits: R('Er passt ja auch! Nur nicht gleichzeitig mit meinen Beinen.'),
    knees: R('V-TGM! Das waren meine Knie! Alle beide!'),
    button: V('I pressed the button to find out what it does. Now I know. I am sorry.', 'Ich habe den Knopf gedrückt, um herauszufinden, was er macht. Jetzt weiß ich es. Entschuldige.'),
    legs: R('So. Meine Beine wohnen jetzt im Gang. Wer vorbei will, muss klettern. Das gilt leider auch für dich, ICH.'),
  },
  secret: {
    count: V('I am going to count the emergency exits. I will be back in four minutes.', 'Ich gehe die Notausgänge zählen. In vier Minuten bin ich zurück.'),
    eight: R('Es sind acht. Es sind jedes Mal acht.'),
    always: V('I count them every time. That is why it is always eight.', 'Ich zähle sie jedes Mal. Deshalb sind es immer acht.'),
    gone: R('Ist sie weg? Gut. ICH, ich muss dir etwas sagen, und du darfst nicht lachen.'),
    fear: R('Ich liebe Fliegen überhaupt nicht. Ich habe ANGST vorm Fliegen. Richtig schlimme Angst.'),
    late: R('Vor fünf Jahren habe ich V-TGM gesagt, dass ich gern fliege. Und seitdem ist es irgendwie zu spät, um das zurückzunehmen.'),
    q1: I('Warum sagst du es ihr nicht einfach?'),
    a1: R('Weil sie dann fragt, warum ich es fünf Jahre lang nicht gesagt habe. Und darauf habe ich keine gute Antwort. Ich habe wirklich gesucht.'),
    q2: I('Wie hast du die Flüge denn bisher überstanden?'),
    a2: R('Gute Frage! Genau darum geht es.'),
    q3: I('Ich lache nicht.'),
    a3: R('Danke. Unter deiner Kapuze sieht man das ja nie so genau, aber danke.'),
    tablets: R('Ich habe nämlich DIE hier. Schlaftabletten für den Tank. Eine pro Flugstunde. Ich schlafe ein, bevor wir abheben, und wache auf, wenn wir gelandet sind. So mache ich das auf jedem Flug.'),
    relaxed: R('V-TGM denkt, ich bin einfach ein sehr entspannter Passagier.'),
    label: I('Auf der Dose steht „Pfefferminz“.'),
    disguise: R('Das habe ich draufgeklebt. Tarnung! Falls sie mal in meine Tasche guckt.'),
    strong: R('Die alten Tabletten gibt es leider nicht mehr. Das hier sind die neuen, EXTRA STARK. Auf der Packung steht: „Schaltet garantiert alles ab.“ ALLES! Ist das nicht großartig?'),
    all: I('Was heißt denn „alles“?'),
    leaflet: R('Keine Ahnung. Das steht bestimmt im Beipackzettel, aber der ist länger als ich.'),
    coffee: R('Den Kaffee lasse ich heute stehen. Koffein und Schlaftabletten vertragen sich nicht. Ich habe das einmal ausprobiert und dann eine Stunde lang im Schlaf salutiert.'),
    counting: R('Acht Stunden Flug, acht Tabletten. Eins. Zwei. Drei. Vier. Fünf. Sechs. Sieben. Und acht. Ich habe zweimal nachgerechnet.'),
    tin: R('So. Und jetzt das Wichtigste: Du nimmst die Dose. Bei mir findet V-TGM sie sofort. Bei dir sucht sie nicht.'),
    promise: R('Und du sagst ihr NICHTS davon. Versprochen?'),
    p1: I('Versprochen.'),
    p1r: R('Du bist ein echter Freund.'),
    p2: I('Ich halte das für keine gute Idee. Aber gut: versprochen.'),
    p2r: R('Das sagt V-TGM auch immer über meine Ideen. Und es geht fast jedes Mal gut.'),
    p3: I('Und wenn sie mich direkt fragt?'),
    p3r: R('Dann sagst du, dass ich schlafe. Das stimmt ja auch! Also: versprochen?'),
    p3i: I('Versprochen.'),
    out: R('Danke, ICH. Weck mich, wenn wir … wenn wir da … oh. Die sind aber wirklich stark.'),
    pocket: N('Die Dose wanderte in meine Manteltasche. Da war noch Platz, gleich neben meinem schlechten Gefühl.'),
  },
  night: {
    exits: V('Eight exits. One of them is behind a curtain. I have complained.', 'Acht Ausgänge. Einer davon ist hinter einem Vorhang. Ich habe mich beschwert.'),
    asleep: V('He is asleep already? He usually talks until the seat belt sign goes off.', 'Er schläft schon? Sonst redet er, bis das Anschnallzeichen ausgeht.'),
    nervous: V('Good. He was nervous today, and he thinks I did not notice. Let him sleep.', 'Gut. Er war heute nervös, und er glaubt, ich hätte es nicht gemerkt. Lass ihn schlafen.'),
    pa: PA('Meine Damen und Herren, wir dimmen jetzt das Kabinenlicht, damit Sie ein wenig ruhen können. Wir befinden uns weiterhin in unserer Warteposition.'),
    eyes: N('Ich wollte nur kurz die Augen zumachen.'),
  },
  report: {
    way1: T('Verzeihung. Ihre Beine befinden sich im Verkehrsweg.'),
    way2: T('Verzeihung. Ihre Beine befinden sich weiterhin im Verkehrsweg.'),
    legs: V('R-3MI. Your legs. The trolley wants to pass.', 'R-3MI. Deine Beine. Der Wagen möchte vorbei.'),
    woke: N('Ich wurde wach, weil jemand sehr ruhig sprach. Ich musste den Start verschlafen haben: Draußen war es dunkel, und alles brummte gleichmäßig.'),
    standby: V('His eye is off. That is normal. His standby light is off. That is not normal. It has not been off once in five years.', 'Sein Auge ist aus. Das ist normal. Sein Bereitschaftslicht ist aus. Das ist nicht normal. Es war in fünf Jahren kein einziges Mal aus.'),
    test1: V('Test one. He answers to this even in his sleep. R-3MI, there is coffee.', 'Erster Test. Darauf antwortet er sogar im Schlaf. R-3MI, es gibt Kaffee.'),
    correct: T('Das ist korrekt. Es gibt Kaffee.'),
    test2: V('Test two. No resistance in the joints.', 'Zweiter Test. Kein Widerstand in den Gelenken.'),
    saw: V('You were sitting right behind him. Did you see anything?', 'Du hast direkt hinter ihm gesessen. Hast du etwas gesehen?'),
    q1: I('Er schläft nur. Da bin ich ganz sicher.'),
    a1: V('I know his sleep. He hums. His light blinks every four seconds. He says ‘Hiii’ when he hears his designation. This is not his sleep.', 'Ich kenne seinen Schlaf. Er summt. Sein Licht blinkt alle vier Sekunden. Er sagt „Hiii“, wenn er seine Bezeichnung hört. Das hier ist nicht sein Schlaf.'),
    q2: I('Vielleicht ist er nur sehr, sehr müde.'),
    a2: V('I have a list of everything he does when he is tired. It has forty-one entries. ‘Goes dark’ is not on it.', 'Ich habe eine Liste mit allem, was er tut, wenn er müde ist. Sie hat einundvierzig Einträge. „Wird dunkel“ steht nicht darauf.'),
    q3: I('V-TGM, es gibt da etwas, das du wissen solltest.'),
    a3: V('Later. First I collect the facts, then we talk.', 'Später. Zuerst sammle ich die Fakten, dann reden wir.'),
    a3n: N('Ich hatte es versprochen. Und sie hörte mir ohnehin gerade nicht zu.'),
    sea: V('This morning he said he would show me the sea. He keeps his plans. He once went to a dentist appointment, and he has no teeth.', 'Heute Morgen hat er gesagt, dass er mir das Meer zeigt. Er hält seine Pläne ein. Er ist einmal zu einem Zahnarzttermin gegangen, und er hat keine Zähne.'),
    death: V('I am reporting a death.', 'Ich melde einen Todesfall.'),
    menu: T('Einen Moment, bitte. … „Todesfall“ steht heute leider nicht auf der Karte. Darf es stattdessen ein Tomatensaft sein?'),
    order: V('I am not ordering one. I am reporting one. Row fourteen, seat C.', 'Ich bestelle keinen. Ich melde einen. Reihe vierzehn, Platz C.'),
    form: T('Verstanden. Dafür ist Formular 303-T vorgesehen, in dreifacher Ausfertigung. Ich informiere den Kapitän.'),
    pa1: PA('Meine Damen und Herren, hier spricht noch einmal Ihr Kapitän. Mir wird soeben ein außerordentlicher Vorfall in Reihe vierzehn gemeldet.'),
    pa2: PA('Bitte bleiben Sie ruhig, und bleiben Sie auf Ihren Plätzen. Bis der Vorfall geklärt ist, verbleiben wir in unserer Warteposition.'),
  },
  duty: {
    section: T('Formular 303-T, Abschnitt 4: „Der Fundort ist von einer unbeteiligten Person in Augenschein zu nehmen.“'),
    you: T('Unbeteiligt ist, wer in der Reihe dahinter gesessen hat. Das sind Sie. Bitte treten Sie vor.'),
    warned: I('Er hatte mich gewarnt: Wer vorbei will, muss klettern. Ich hätte klettern sollen.'),
    evidence: V('Please do not fall on the evidence.', 'Fall bitte nicht auf die Beweise.'),
    notMe: I('Ich bin doch kein Ermittler.'),
    kit: T('Dafür führen wir das Junior-Detektiv-Set aus dem Bordshop. Hut, Lupe und Notizblock, ab sechs Jahren. Für Ermittlungen an Bord leihweise.'),
    office: T('Damit sind Sie die Bordermittlung. Herzlichen Glückwunsch. Bitte fassen Sie nichts an, außer mit der Lupe.'),
    look: V('Look at everything in this row. Tell me what you see, not what you think. I will do the thinking.', 'Sieh dir alles in dieser Reihe an. Sag mir, was du siehst, und nicht, was du denkst. Das Denken übernehme ich.'),
  },
  find: {
    r3miA: I('Auge aus. Brustlicht aus. Die Ringe an Schulter und Ellbogen: auch aus. So dunkel habe ich ihn noch nie gesehen.'),
    r3miB: I('Aber wenn ich ganz nah herangehe, höre ich etwas. Ein leises, gleichmäßiges Pfeifen, wie ein Wasserkessel, der sehr weit weg ist.'),
    r3miV: V('That is the pressure valve of his tank. It keeps doing that for hours after a shutdown.', 'Das ist das Überdruckventil an seinem Tank. Das macht es noch Stunden nach einer Abschaltung.'),
    r3miN: N('Oder er schnarcht. Aber ich hatte etwas versprochen.'),
    tankA: I('Die Flüssigkeit in seinem Tank ist heller als sonst. Und sie sprudelt, ganz fein, wie Brause.'),
    tankV: V('His fluid does not sparkle. It has never sparkled. Somebody put something into his tank.', 'Seine Flüssigkeit sprudelt nicht. Sie hat noch nie gesprudelt. Jemand hat ihm etwas in den Tank getan.'),
    tankN: N('Ich wusste sogar, wer. Er lag direkt vor mir und pfiff.'),
    bagA: I('Seine Reisetasche. Obenauf liegt eine Packliste: „Eimer (für den Strand, wir vertragen uns wieder). Schaufel. Sonnenhut. PFEFFERMINZ (WICHTIG!!!).“'),
    bagV: V('That makes no sense. He does not like peppermint.', 'Das ergibt keinen Sinn. Er mag kein Pfefferminz.'),
    bagN: N('Dazu sagte ich lieber nichts.'),
    pocketA: I('Meine Manteltasche. Darin: meine Bordkarte und eine leere Dose, auf der „Pfefferminz“ steht.'),
    pocketB: I('Ich stecke sie schnell wieder ein, bevor jemand fragt, was ich da habe.'),
  },
  odd: {
    coffeeA: I('Sein Kaffee steht noch auf dem Klapptisch. Er hat ihn nicht angerührt.'),
    coffeeB: I('Die Oberfläche ist spiegelglatt. In drei Stunden hat hier nichts gewackelt, nicht ein einziges Mal. Das muss der ruhigste Flug sein, den es je gab.'),
    coffeeV: V('The coffee has not moved since boarding. I am noting that. It is not our problem right now.', 'Der Kaffee hat sich seit dem Einsteigen nicht bewegt. Ich merke mir das. Es ist gerade nicht unser Problem.'),
    windowA: I('Es regnet immer noch. Die Tropfen laufen schnurgerade die Scheibe herunter, genau wie beim Einsteigen.'),
    windowB: I('Ich schreibe das auf. Ich weiß noch nicht, warum.'),
    signA: I('Das Anschnallzeichen leuchtet. Seit dem Einsteigen, ohne eine einzige Pause.'),
    signB: I('Dabei hat es nicht ein einziges Mal gewackelt.'),
    screenA: I('„Ihre Flugroute wird geladen.“ Der Balken steht bei null Prozent. Das stand da vor drei Stunden auch schon.'),
    screenT: T('Die Karte erscheint, sobald es eine Route gibt.'),
  },
  more: {
    wish: T('Haben Sie einen Wunsch? Kaffee, Tee oder ein Formular?'),
    howLong: I('Wie lange dauert der Flug noch?'),
    eightHours: T('Die Flugzeit beträgt acht Stunden. Daran hat sich nichts geändert.'),
    notYet: V('You have not looked at enough yet. Three things, at least. I am counting.', 'Du hast dir noch nicht genug angesehen. Mindestens drei Dinge. Ich zähle mit.'),
  },
  case: {
    all: I('Ich habe mir alles angesehen.'),
    sum: V('Then I will summarise.', 'Dann fasse ich zusammen.'),
    one: V('Fact one: he is not asleep, because I know his sleep.', 'Erstens: Er schläft nicht, denn ich kenne seinen Schlaf.'),
    two: V('Fact two: his fluid is sparkling, and it has never sparkled.', 'Zweitens: Seine Flüssigkeit sprudelt, und sie hat noch nie gesprudelt.'),
    three: V('Fact three: he did not touch his coffee.', 'Drittens: Er hat seinen Kaffee nicht angerührt.'),
    case: V('Somebody on this plane put something into his tank. This was not an accident. This is a case.', 'Jemand in diesem Flugzeug hat ihm etwas in den Tank getan. Das war kein Unfall. Das ist ein Fall.'),
    formM: T('Dann benötigen Sie zusätzlich Formular 303-M. Ebenfalls in dreifacher Ausfertigung.'),
    nobody: V('Nobody leaves this plane until I know who did it.', 'Niemand verlässt dieses Flugzeug, bevor ich weiß, wer es war.'),
    arrange: T('Das lässt sich einrichten.'),
    weight: N('In meiner Manteltasche lag eine leere Dose, auf der „Pfefferminz“ stand. Sie hatte noch nie so viel gewogen.'),
  },
} as const;

/* ------------------------------------------------------------------ the screenplay (reading order) */

export interface Dir { dir: string }
export interface Card { card: string }
export interface Choice { options: Array<{ pick: Say; then: Array<Say | Dir> }> }
export interface Part { part: string; note?: string; items: Item[] }
export type Item = Say | Dir | Card | Choice | Part;
export interface SceneDoc { title: string; items: Item[] }

const d = (dir: string): Dir => ({ dir });
const k = K0;

export const SEATS_NOTE = 'Seats: V-TGM 13C, R-3MI 14C, ICH 15C, all on the aisle, one behind the other.';

export const SCREENPLAY: SceneDoc[] = [
  {
    title: '1 · Der letzte Passagier',
    items: [
      d('Night, rain. The front cabin door. ICH comes in from the jet bridge. T-R0LL1, the service trolley, is parked at the door.'),
      k.board.pass, k.board.name, k.board.system, k.board.risk, k.board.none, k.board.welcome,
      d('The door closes. The player takes over and walks down the aisle. The announcement runs while they walk.'),
      k.board.pa1, k.board.pa2, k.board.pa3,
      { part: 'Unterwegs (optional)', items: [
        d('The coffee machine in the galley.'), k.way.coffee,
        d('The window in row 11.'), k.way.window,
        d('A sleeping passenger.'), k.way.sleeper,
        d('T-R0LL1, asked again.'), k.way.trolley,
      ] },
    ],
  },
  {
    title: '2 · Wiedersehen in Reihe 14',
    items: [
      d('R-3MI is standing in the aisle, looking down at seat 14C. V-TGM stands next to 13C. On the tray table next to his seat: a full cup of coffee.'),
      k.reunion.there, k.reunion.saw, k.reunion.wait, k.reunion.trolley, k.reunion.nodded, k.reunion.sill,
      { options: [
        { pick: k.reunion.q1, then: [k.reunion.a1r, k.reunion.a1v] },
        { pick: k.reunion.q2, then: [k.reunion.a2r, k.reunion.a2v] },
        { pick: k.reunion.q3, then: [k.reunion.a3r, k.reunion.a3v] },
      ] },
      d('R-3MI points at the window.'),
      k.reunion.coin, k.reunion.complaint,
    ],
  },
  {
    title: '3 · R-3MI gegen den Sitz',
    items: [
      d('A chime.'),
      k.seat.pa, k.seat.love,
      d('V-TGM takes three steps, hops, and sits in 13C.'),
      k.seat.thirteen, k.seat.goFirst,
      d('He presses himself against the seats to let ICH through. His head meets the overhead bin. ICH walks past and stops at row 15.'),
      k.seat.bin,
      d('First attempt: R-3MI sits down. His tank hits the backrest, his knees hit the seat in front.'),
      k.seat.built,
      d('Second attempt: he pulls his knees up to his chin.'),
      k.seat.measured, k.seat.fits,
      d('V-TGM presses a button on her armrest. Her backrest comes down on his knees.'),
      k.seat.knees, k.seat.button,
      d('Third attempt: he turns sideways and swings both legs out into the aisle.'),
      k.seat.legs,
    ],
  },
  {
    title: '4 · Das Geheimnis',
    items: [
      k.secret.count, k.secret.eight, k.secret.always,
      d('She hops down and walks off toward the front. R-3MI watches until she is gone, then turns to ICH behind him and lowers his voice.'),
      k.secret.gone, k.secret.fear, k.secret.late,
      { options: [
        { pick: k.secret.q1, then: [k.secret.a1] },
        { pick: k.secret.q2, then: [k.secret.a2] },
        { pick: k.secret.q3, then: [k.secret.a3] },
      ] },
      d('He produces a small tin.'),
      k.secret.tablets, k.secret.relaxed, k.secret.label, k.secret.disguise, k.secret.strong, k.secret.all, k.secret.leaflet, k.secret.coffee,
      d('He opens the filler cap of his tank and drops the tablets in, one by one. The liquid starts to sparkle.'),
      k.secret.counting, k.secret.tin, k.secret.promise,
      { options: [
        { pick: k.secret.p1, then: [k.secret.p1r] },
        { pick: k.secret.p2, then: [k.secret.p2r] },
        { pick: k.secret.p3, then: [k.secret.p3r, k.secret.p3i] },
      ] },
      k.secret.out,
      d('He switches off, one light after the other: the eye, the chest light, the ring on his shoulder, the ring on his elbow. The liquid in the tank settles to a fine sparkle. He sinks against the backrest. His legs stay in the aisle.'),
      k.secret.pocket,
    ],
  },
  {
    title: '5 · Licht aus',
    items: [
      d('V-TGM comes back.'),
      k.night.exits, k.night.asleep, k.night.nervous,
      d('She hops into her seat. ICH sits down in 15C.'),
      k.night.pa, k.night.eyes,
      d('The lights go down.'),
      { card: 'DREI STUNDEN SPÄTER' },
    ],
  },
  {
    title: '6 · Die Meldung',
    items: [
      d('The cabin is dim and humming. T-R0LL1 comes down the aisle with the coffee pot and runs into R-3MI\'s legs.'),
      k.report.way1,
      d('It rolls back a little and runs into them again.'),
      k.report.way2, k.report.legs,
      d('Nothing. She climbs onto her seat and looks at him over the backrest.'),
      k.report.woke, k.report.standby, k.report.test1, k.report.correct,
      d('Nothing. R-3MI\'s arm slides off his knee and swings.'),
      d('V-TGM lifts the arm with both hands and lets go. It drops.'),
      k.report.test2, k.report.saw,
      { options: [
        { pick: k.report.q1, then: [k.report.a1] },
        { pick: k.report.q2, then: [k.report.a2] },
        { pick: k.report.q3, then: [k.report.a3, k.report.a3n] },
      ] },
      d('V-TGM looks at R-3MI. Quieter:'),
      k.report.sea,
      d('She presses the call button. A chime.'),
      k.report.death, k.report.menu, k.report.order, k.report.form, k.report.pa1, k.report.pa2,
      d('All the cabin lights come on.'),
      { card: 'DER AUSSERORDENTLICHE RÄTSELHAFTE TODESFALL VON R-3MI' },
    ],
  },
  {
    title: '7 · Die Bordermittlung',
    items: [
      d('T-R0LL1 has rolled back two rows to make room.'),
      k.duty.section, k.duty.you,
      d('ICH gets up, steps forward, and falls over R-3MI\'s legs.'),
      k.duty.warned, k.duty.evidence, k.duty.notMe, k.duty.kit,
      d('A drawer slides out of the trolley. ICH puts the hat on top of the hood. It is too small.'),
      k.duty.office, k.duty.look,
      d('The player takes over. Goal: examine at least three things in row 14, then talk to V-TGM.'),
      { part: 'Befunde (page 1 of the case file)', items: [
        d('R-3MI.'), k.find.r3miA, k.find.r3miB, k.find.r3miV, k.find.r3miN,
        d('The tank.'), k.find.tankA, k.find.tankV, k.find.tankN,
        d('The travel bag.'), k.find.bagA, k.find.bagV, k.find.bagN,
        d('The coat pocket (a button in the HUD).'), k.find.pocketA, k.find.pocketB,
      ] },
      { part: 'Ungereimtheiten (page 2 of the case file)', items: [
        d('The coffee.'), k.odd.coffeeA, k.odd.coffeeB, k.odd.coffeeV,
        d('The window.'), k.odd.windowA, k.odd.windowB,
        d('The seatbelt sign.'), k.odd.signA, k.odd.signB,
        d('The screen.'), k.odd.screenA, k.odd.screenT,
      ] },
      { part: 'Sonst noch', items: [
        d('T-R0LL1.'), k.more.wish, k.more.howLong, k.more.eightHours,
        d('V-TGM, too early.'), k.more.notYet,
      ] },
    ],
  },
  {
    title: '8 · Ein Fall',
    items: [
      d('ICH reports to V-TGM.'),
      k.case.all, k.case.sum, k.case.one, k.case.two, k.case.three, k.case.case, k.case.formM, k.case.nobody, k.case.arrange, k.case.weight,
      { card: 'FORTSETZUNG FOLGT · Kapitel 1: Tatort Reihe 14' },
    ],
  },
];
