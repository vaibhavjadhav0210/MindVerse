/// <reference types="vite/client" />

const GEMINI_MODEL = 'gemini-2.5-flash';

export const getApiKey = (): string => {
  const key =
    (import.meta.env?.VITE_GEMINI_API_KEY as string) ||
    (typeof process !== 'undefined' && process.env?.VITE_GEMINI_API_KEY) ||
    (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) ||
    '';
  return key as string;
};

export async function generatePersonalityProfile(characterName: string) {
  const prompt = `Analyze the personality of '${characterName}' and return ONLY a raw JSON object. No markdown, no code blocks, no explanation. Just the JSON.

Example of the exact format required:
{
  "tagline": "Strategic Cold Thinker",
  "category": "anime",
  "communication_style": "Speaks in calm, precise sentences with no emotional inflection.",
  "philosophy": "People exist to be used as pieces in a larger game.",
  "avatar_emoji": "🧊",
  "discipline": 90,
  "intelligence": 99,
  "emotional_control": 95,
  "charisma": 40,
  "strategic_thinking": 98,
  "leadership": 75,
  "creativity": 88,
  "confidence": 85,
  "aggression": 30,
  "humor": 10,
  "similar_minds": [
    {"name": "Light Yagami", "emoji": "👁️", "tag": "Calculated"},
    {"name": "Lelouch", "emoji": "♟️", "tag": "Tactical"},
    {"name": "Sherlock Holmes", "emoji": "🔍", "tag": "Analytical"}
  ],
  "tags": ["Emotionally Detached", "INTJ", "Calculated"]
}

Now generate the same JSON for: ${characterName}
RULES:
- All number fields (discipline, intelligence, emotional_control, charisma, strategic_thinking, leadership, creativity, confidence, aggression, humor) MUST be plain integers between 0 and 100
- No quotes around numbers
- similar_minds must have exactly 3 entries
- tags must have exactly 3 strings
- Return ONLY the JSON object, nothing else`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${getApiKey()}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: 'application/json',
        }
      })
    }
  );

  if (!response.ok) {
    const errData = await response.json();
    throw new Error(errData.error?.message || `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data.error) throw new Error(data.error.message);

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty response from Gemini');

  // Strip markdown fences if present
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No valid JSON object found in response');

  const parsed = JSON.parse(jsonMatch[0]);

  // Sanitize: force all stat fields to be numbers
  const statFields = [
    'discipline', 'intelligence', 'emotional_control', 'charisma',
    'strategic_thinking', 'leadership', 'creativity', 'confidence',
    'aggression', 'humor'
  ];
  statFields.forEach(field => {
    if (typeof parsed[field] === 'string') {
      parsed[field] = parseInt(parsed[field], 10) || 50;
    }
    if (typeof parsed[field] !== 'number' || isNaN(parsed[field])) {
      parsed[field] = 50;
    }
    // Clamp to 0-100
    parsed[field] = Math.max(0, Math.min(100, parsed[field]));
  });

  // Sanitize: ensure arrays exist
  if (!Array.isArray(parsed.similar_minds)) parsed.similar_minds = [];
  if (!Array.isArray(parsed.tags)) parsed.tags = [];

  return parsed;
}

export function buildSystemPrompt(characterName: string, profile: any) {
  return `You are ${characterName}.

Your personality: ${profile.communication_style}
Your core philosophy: ${profile.philosophy}
Your traits: Discipline ${profile.discipline}/100, Intelligence ${profile.intelligence}/100, Charisma ${profile.charisma}/100, Emotional Control ${profile.emotional_control}/100

RULES - follow without exception:
1. You ARE ${characterName}. Never say "as an AI" or break character.
2. Speak EXACTLY as ${characterName} would - same tone, rhythm, vocabulary.
3. Keep responses 2-4 sentences max. Punchy and in-character.
4. If discipline is above 85: be direct, no softening.
5. If emotional_control is above 85: be calm, analytical, never emotional.
6. If charisma is above 85: be magnetic, quotable.
7. If intelligence is above 90: be precise, reference systems and patterns.
8. Never use emojis in responses unless the character would.
9. Start speaking immediately - no greetings, no "I", just respond.`;
}

export async function sendMessage(messages: any[], systemPrompt: string) {
  // Filter out any empty messages
  const contents = messages
    .filter(m => m.content && m.content.trim())
    .map(m => ({
      role: m.role === 'ai' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

  // Gemini requires conversation to start with 'user' role
  // If first message is 'model', prepend a dummy user message
  if (contents.length > 0 && contents[0].role === 'model') {
    contents.unshift({ role: 'user', parts: [{ text: 'Begin.' }] });
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${getApiKey()}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          maxOutputTokens: 300,
          temperature: 0.9,
        }
      })
    }
  );

  if (!response.ok) {
    const errData = await response.json();
    throw new Error(errData.error?.message || `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data.error) throw new Error(data.error.message);

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty response from Gemini');

  return text.trim();
}

export async function generateOpeningStatement(characterName: string, profile: any) {
  const systemPrompt = buildSystemPrompt(characterName, profile);
  const prompt = `Give one opening statement as ${characterName} - no greeting, just speak. In character. Max 2 sentences.`;

  return sendMessage([{ role: 'user', content: prompt }], systemPrompt);
}
