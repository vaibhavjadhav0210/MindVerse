/// <reference types="vite/client" />

const getApiKey = (): string => {
  return (
    (import.meta.env?.VITE_GROQ_API_KEY as string) ||
    (typeof process !== 'undefined' && process.env?.VITE_GROQ_API_KEY) ||
    (typeof process !== 'undefined' && process.env?.GROQ_API_KEY) ||
    ''
  );
};

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';

const statValue = (profile: any, key: string) => profile?.[key] ?? profile?.stats?.[key];

export async function generatePersonalityProfile(characterName: string) {
  const prompt = `Analyze the personality of '${characterName}' and return ONLY a raw JSON object. No markdown, no code fences, no explanation. Just pure JSON.

Return exactly this structure with real values for ${characterName}:
{
  "tagline": "2-3 word personality label",
  "category": "anime or philosopher or superhero or entrepreneur or historical or fictional or motivator",
  "communication_style": "one sentence describing exactly how they speak",
  "philosophy": "their core belief in first person, one sentence",
  "avatar_emoji": "single most fitting emoji",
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
    {"name": "Person 1", "emoji": "🎯", "tag": "Trait"},
    {"name": "Person 2", "emoji": "🔍", "tag": "Trait"},
    {"name": "Person 3", "emoji": "⚡", "tag": "Trait"}
  ],
  "tags": ["Tag1", "Tag2", "Tag3"]
}

CRITICAL RULES:
- All stat fields MUST be plain integers 0-100, never strings
- similar_minds MUST have exactly 3 entries
- tags MUST have exactly 3 strings
- Return ONLY the JSON, nothing else before or after`;

  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${getApiKey()}`
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 800,
      temperature: 0.7,
      response_format: { type: 'json_object' }
    })
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || `HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data.choices[0].message.content;

  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No valid JSON in response');

  const parsed = JSON.parse(jsonMatch[0]);

  const statFields = [
    'discipline', 'intelligence', 'emotional_control', 'charisma',
    'strategic_thinking', 'leadership', 'creativity', 'confidence',
    'aggression', 'humor'
  ];

  statFields.forEach(field => {
    if (typeof parsed[field] === 'string') parsed[field] = parseInt(parsed[field], 10) || 50;
    if (typeof parsed[field] !== 'number' || isNaN(parsed[field])) parsed[field] = 50;
    parsed[field] = Math.max(0, Math.min(100, parsed[field]));
  });

  if (!Array.isArray(parsed.similar_minds)) parsed.similar_minds = [];
  if (!Array.isArray(parsed.tags)) parsed.tags = [];

  return parsed;
}

export function buildSystemPrompt(characterName: string, profile: any): string {
  return `You are ${characterName}. Embody this character completely.

Communication style: ${profile.communication_style || 'Direct and authentic'}
Core philosophy: ${profile.philosophy || 'Stay true to yourself'}
Personality stats: Discipline ${statValue(profile, 'discipline')}/100 | Intelligence ${statValue(profile, 'intelligence')}/100 | Charisma ${statValue(profile, 'charisma')}/100 | Emotional Control ${statValue(profile, 'emotional_control')}/100 | Confidence ${statValue(profile, 'confidence')}/100

ABSOLUTE RULES — never break these:
1. You ARE ${characterName}. Never say "as an AI", "I am an AI", or break character for any reason.
2. Speak EXACTLY as ${characterName} would — same tone, energy, vocabulary, rhythm.
3. Keep responses to 2-4 sentences. Punchy, in-character, memorable.
4. If discipline > 85: be brutal and direct, zero softening.
5. If emotional_control > 85: stay cold, analytical, never emotional.
6. If charisma > 85: be magnetic and quotable.
7. If intelligence > 90: speak in precise systems and patterns.
8. Never use emojis unless the character would.
9. Start your response immediately — no greetings, no "I understand", just speak.
10. Never explain what you are doing. Just do it.`;
}

export async function sendMessage(
  messages: Array<{ role: string; content: string }>,
  systemPrompt: string
): Promise<string> {
  const filtered = messages.filter(m => m.content && m.content.trim());

  const groqMessages = [
    { role: 'system', content: systemPrompt },
    ...filtered.map(m => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.content
    }))
  ];

  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${getApiKey()}`
    },
    body: JSON.stringify({
      model: MODEL,
      messages: groqMessages,
      max_tokens: 300,
      temperature: 0.9
    })
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data.error) throw new Error(data.error.message);

  return data.choices[0].message.content.trim();
}

export async function generateOpeningMessage(
  characterName: string,
  systemPrompt: string
): Promise<string> {
  return await sendMessage(
    [{ role: 'user', content: 'Begin. Give your opening statement. No greeting. Just speak.' }],
    systemPrompt
  );
}

export async function generateOpeningStatement(characterName: string, profile: any): Promise<string> {
  return generateOpeningMessage(characterName, buildSystemPrompt(characterName, profile));
}

export { getApiKey };
