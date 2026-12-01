import { z } from 'zod';

import { askOllama } from '../ollama-client.js';

export const generateTwigsInputSchema = {
  deal: z
    .record(z.string(), z.unknown())
    .describe('AllianceOS deal data'),

  proposal: z
    .record(z.string(), z.unknown())
    .describe('Generated proposal'),

  context: z
    .string()
    .min(1)
    .describe(
      'Business context, meeting notes, voice dump, or customer requirements',
    ),
};

type Twig = {
  id: string;
  field: string;
  instruction: string;
  required: boolean;
  source: string;
};

type AiTwigResponse = {
  twigs?: Twig[];
};

export async function generateTwigs(input: {
  deal: Record<string, unknown>;
  proposal: Record<string, unknown>;
  context: string;
}) {
  const compactDeal = {
    name: input.deal.name,
    product: input.deal.product,
    partnerRole:
      input.deal.partnerRole,
    stage: input.deal.stage,
  };

  const compactProposal = {
    title:
      input.proposal.title,

    executiveSummary:
      input.proposal.executiveSummary,

    customerProblem:
      input.proposal.customerProblem,

    solution:
      input.proposal.solution,

    partner:
      input.proposal.partner,

    nextSteps:
      input.proposal.nextSteps,
  };

  const prompt = `
Return ONLY valid JSON.

You are the AllianceOS AI Twig Agent.

A Twig is an INTERNAL instruction for modifying a GTM proposal.

Rules:
- JSON only.
- No markdown.
- No explanation.
- No reasoning.
- Do not write the proposal.
- Do not write an email.
- Create a Twig only when the business context requires a change.
- Never invent facts.
- Never invent pricing, dates, metrics, products, or commitments.
- Twig instructions are internal.
- Use source "ai-twig-agent".
- required must be true when explicitly required.
- If no change is required return {"twigs":[]}.

Allowed fields:
title
executiveSummary
customerProblem
solution
nextSteps

Required format:

{
  "twigs": [
    {
      "id": "twig-001",
      "field": "executiveSummary",
      "instruction": "Emphasize the joint value of AllianceOS and the selected partner.",
      "required": true,
      "source": "ai-twig-agent"
    }
  ]
}

DEAL:
${JSON.stringify(compactDeal)}

PROPOSAL:
${JSON.stringify(compactProposal)}

BUSINESS CONTEXT:
${input.context}

Identify only the changes explicitly required by the business context.
`;

  const raw =
    await askOllama(prompt);

  const parsed =
    parseAiResponse(raw);

  const twigs =
    normalizeTwigs(parsed);

  return {
    twigs,
    count: twigs.length,
    source: 'ai-twig-agent',
    generatedAt:
      new Date().toISOString(),
  };
}

function parseAiResponse(
  raw: string,
): AiTwigResponse {
  const text =
    raw
      .trim()
      .replace(
        /^```json\s*/i,
        '',
      )
      .replace(
        /^```\s*/i,
        '',
      )
      .replace(
        /\s*```$/i,
        '',
      )
      .trim();

  try {
    return JSON.parse(
      text,
    ) as AiTwigResponse;
  } catch {
    // Continue with JSON extraction.
  }

  const start =
    text.indexOf('{');

  const end =
    text.lastIndexOf('}');

  if (
    start >= 0 &&
    end > start
  ) {
    const candidate =
      text.substring(
        start,
        end + 1,
      );

    try {
      return JSON.parse(
        candidate,
      ) as AiTwigResponse;
    } catch {
      // Continue to failure.
    }
  }

  throw new Error(
    `AI Twig Agent returned invalid JSON: ${raw}`,
  );
}

function normalizeTwigs(
  response: AiTwigResponse,
): Twig[] {
  if (
    !Array.isArray(
      response.twigs,
    )
  ) {
    return [];
  }

  const allowedFields =
    new Set([
      'title',
      'executiveSummary',
      'customerProblem',
      'solution',
      'nextSteps',
    ]);

  return response.twigs
    .filter(
      (twig) =>
        twig &&
        typeof twig.field ===
          'string' &&
        allowedFields.has(
          twig.field,
        ) &&
        typeof twig.instruction ===
          'string' &&
        twig.instruction.trim(),
    )
    .map(
      (
        twig,
        index,
      ) => ({
        id:
          typeof twig.id ===
            'string' &&
          twig.id.trim()
            ? twig.id
            : `twig-${String(
                index + 1,
              ).padStart(
                3,
                '0',
              )}`,

        field:
          twig.field.trim(),

        instruction:
          twig.instruction.trim(),

        required:
          twig.required !==
          false,

        source:
          'ai-twig-agent',
      }),
    );
}
