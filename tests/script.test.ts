import { describe, expect, it } from 'vitest';
import {
  DAILY_PHRASE_MAX_CHARS,
  DIALOGUE_MAX_LINES,
  charCount,
  dialogueWords,
  lengthVerdict,
  parseScript,
  scriptPayloadSchema,
} from '@/lib/script';

const valid = () => ({
  title: 'Edición lunes: arrancamos livianos',
  daily_phrase: 'Hoy alcanza con hacer una cosa bien y tomar agua.',
  summary_md: '- Clima: 31 °C de sensación.\n- Una recomendación de libro.',
  dialogue: [
    { speaker: 'HostA', text: 'Buen día, arrancamos.' },
    { speaker: 'HostB', text: 'Arrancamos, pero con mate.' },
  ],
});

describe('scriptPayloadSchema', () => {
  it('acepta el ejemplo del SPEC y recorta los espacios', () => {
    const input = valid();
    input.title = '  Edición lunes: arrancamos livianos  ';
    const out = scriptPayloadSchema.parse(input);
    expect(out.title).toBe('Edición lunes: arrancamos livianos');
    expect(out.dialogue).toHaveLength(2);
  });

  it('la frase del día llega justo a 110 caracteres y no pasa de ahí', () => {
    const at = { ...valid(), daily_phrase: 'a'.repeat(DAILY_PHRASE_MAX_CHARS) };
    const over = { ...valid(), daily_phrase: 'a'.repeat(DAILY_PHRASE_MAX_CHARS + 1) };
    expect(scriptPayloadSchema.safeParse(at).success).toBe(true);
    expect(scriptPayloadSchema.safeParse(over).success).toBe(false);
  });

  it('cuenta caracteres como una persona: 110 emojis o tildes compuestas entran', () => {
    const emojis = '🌿'.repeat(DAILY_PHRASE_MAX_CHARS);
    const combined = 'e\u0301'.repeat(DAILY_PHRASE_MAX_CHARS);
    expect(emojis.length).toBe(220);
    expect(charCount(emojis)).toBe(110);
    expect(charCount(combined)).toBe(110);
    expect(scriptPayloadSchema.safeParse({ ...valid(), daily_phrase: emojis }).success).toBe(true);
    expect(scriptPayloadSchema.safeParse({ ...valid(), daily_phrase: combined }).success).toBe(true);
  });

  it('solo hay dos voces: HostA y HostB', () => {
    const bad = valid();
    bad.dialogue[1] = { speaker: 'HostC', text: 'Hola' };
    expect(scriptPayloadSchema.safeParse(bad).success).toBe(false);
    const lower = valid();
    lower.dialogue[0] = { speaker: 'hosta', text: 'Hola' };
    expect(scriptPayloadSchema.safeParse(lower).success).toBe(false);
  });

  it('tienen que hablar los dos conductores', () => {
    const solo = valid();
    solo.dialogue = [
      { speaker: 'HostA', text: 'Uno' },
      { speaker: 'HostA', text: 'Dos' },
    ];
    expect(parseScript(solo)).toEqual({ ok: false, issues: ['dialogue: Hablan los dos conductores'] });
  });

  it('rechaza textos vacíos, campos de más y diálogos fuera de rango', () => {
    expect(scriptPayloadSchema.safeParse({ ...valid(), title: '   ' }).success).toBe(false);
    expect(scriptPayloadSchema.safeParse({ ...valid(), extra: 1 }).success).toBe(false);
    const lineExtra = valid() as { dialogue: Array<Record<string, unknown>> };
    lineExtra.dialogue[0] = { ...lineExtra.dialogue[0], voice: 'x' };
    expect(scriptPayloadSchema.safeParse(lineExtra).success).toBe(false);
    expect(scriptPayloadSchema.safeParse({ ...valid(), dialogue: [valid().dialogue[0]] }).success).toBe(false);
    const long = Array.from({ length: DIALOGUE_MAX_LINES + 1 }, (_, i) => ({
      speaker: i % 2 ? 'HostB' : 'HostA',
      text: 'Hola',
    }));
    expect(scriptPayloadSchema.safeParse({ ...valid(), dialogue: long }).success).toBe(false);
  });
});

describe('parseScript', () => {
  it('con un guion bueno devuelve el payload', () => {
    expect(parseScript(valid())).toEqual({ ok: true, payload: valid() });
  });

  it('con uno malo devuelve cada problema con su ruta, para el log', () => {
    const res = parseScript({ ...valid(), daily_phrase: 'x'.repeat(111), dialogue: [{ speaker: 'HostA', text: '' }] });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.issues).toContain('daily_phrase: Máximo 110 caracteres');
    expect(res.issues.some((i) => i.startsWith('dialogue.0.text:'))).toBe(true);
    expect(parseScript('no es json').ok).toBe(false);
  });
});

describe('largo del episodio', () => {
  it('cuenta las palabras del diálogo y dice si quedó en 650 a 800', () => {
    // «Buen día, arrancamos.» son 3 y «Arrancamos, pero con mate.» son 4.
    expect(dialogueWords(scriptPayloadSchema.parse(valid()))).toBe(7);
    expect(lengthVerdict(649)).toBe('short');
    expect(lengthVerdict(650)).toBe('ok');
    expect(lengthVerdict(800)).toBe('ok');
    expect(lengthVerdict(801)).toBe('long');
  });
});
