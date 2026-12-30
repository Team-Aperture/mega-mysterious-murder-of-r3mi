/**
 * What ICH writes into the case file. Page 1 ("Befunde") is what V-TGM asked for; page 2
 * ("Ungereimtheiten") is where ICH notes things that do not fit, without knowing why yet.
 */
export interface Entry { title: string; note: string }

export const FINDINGS: Record<string, Entry> = {
  r3mi: { title: 'R-3MI, Platz 14C', note: 'Auge, Brustlicht und beide Ringe sind dunkel. Er reagiert auf nichts. Von ganz nah hört man ein leises, gleichmäßiges Pfeifen. V-TGM sagt: das Überdruckventil.' },
  tank: { title: 'Der Tank', note: 'Die Flüssigkeit ist heller als sonst und sprudelt fein, wie Brause. V-TGM sagt: Jemand hat etwas hineingetan.' },
  bag: { title: 'Die Reisetasche', note: 'Obenauf die Packliste: Eimer, Schaufel, Sonnenhut, PFEFFERMINZ (WICHTIG!!!). V-TGM sagt: Er mag kein Pfefferminz.' },
  pocket: { title: 'Meine Manteltasche', note: 'Meine Bordkarte. Und eine leere Dose, auf der „Pfefferminz“ steht. Davon weiß außer mir niemand.' },
};

export const ODDITIES: Record<string, Entry> = {
  coffee: { title: 'Der Kaffee', note: 'Unberührt, die Oberfläche spiegelglatt. In drei Stunden hat hier nichts gewackelt.' },
  window: { title: 'Das Fenster', note: 'Es regnet. Die Tropfen laufen schnurgerade nach unten, genau wie beim Einsteigen.' },
  sign: { title: 'Das Anschnallzeichen', note: 'Es leuchtet seit dem Einsteigen, ohne eine einzige Pause.' },
  screen: { title: 'Der Bildschirm', note: '„Ihre Flugroute wird geladen.“ Null Prozent, seit drei Stunden. T-R0LL1 sagt: Die Karte erscheint, sobald es eine Route gibt.' },
};

/** The coat pocket is ICH's own business: V-TGM does not count it. */
export const counted = (findings: string[], oddities: string[]): number => findings.filter((f) => f !== 'pocket').length + oddities.length;
