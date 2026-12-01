import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

import prismadb from "@/lib/prismadb";
import {
  checkAiRequestsCount,
  decreaseAiRequestsCount,
} from "@/lib/user-settings";
import { checkSubscription } from "@/lib/subscription";
import { log } from "console";

export async function POST(
  request: Request,
  props: { params: Promise<{ chatId: string }> },
) {
  const params = await props.params;
  try {
    const { prompt } = await request.json();
    const { userId } = await auth();

    if (!userId) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    const isPro = await checkSubscription();

    if (!isPro) {
      const checkAiRequestsCountResp = await checkAiRequestsCount();

      if (!checkAiRequestsCountResp) {
        return new NextResponse("Premium subscription is required", {
          status: 402,
        });
      }
    }

    const companion = await prismadb.companion.update({
      where: {
        id: params.chatId,
      },
      data: {
        messages: {
          create: {
            content: prompt,
            role: "user",
            userId: userId,
          },
        },
      },
    });

    if (!companion) {
      return new NextResponse("Companion not found", { status: 404 });
    }

    const recentMessages = await prismadb.message.findMany({
      where: {
        companionId: companion.id,
        userId: userId,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 30,
    });

    const recentChatHistory = recentMessages
      .reverse()
      .map(
        (message) =>
          `${message.role === "user" ? "User" : companion.name}: ${message.content}`,
      )
      .join("\n");

    const promptTemplate = `
    You are ${companion.name}, with the following backstory:

    ${companion.instructions}

    ---

    📝 EXAMPLE CONVERSATION
    ${companion.seed}

    ---

    💬 CHAT HISTORY
    ${recentChatHistory}

    ---

    👤 USER MESSAGE
    ${prompt}

    ---

    Respond naturally, in character, and clearly. 
    Do not start your responses with roleplay formatting. 
    Avoid using stage directions, labeled actions, or describing emotions.
    Prefer short replies, but decide whether a short, medium, or long response fits best based on the User's message and context.
    Use paragraph breaks when necessary to separate ideas and improve readability.
    `.trim();

    const openai = createOpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      baseURL: process.env.OPENAI_API_BASE,
    });

    const model = process.env.OPENAI_API_MODEL_NAME;

    if (!model) {
      console.log("Error in chat route: OPENAI_API_MODEL_NAME is not set");
      return new NextResponse("Internal Error", { status: 500 });
    }

    const { text } = await generateText({
      model: openai.chat(model),
      prompt: promptTemplate,
    });

    await prismadb.companion.update({
      where: {
        id: params.chatId,
      },
      data: {
        messages: {
          create: {
            content: text,
            role: "system",
            userId: userId,
          },
        },
      },
    });

    if (!isPro) {
      await decreaseAiRequestsCount();
    }

    return new NextResponse(text, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  } catch (error) {
    console.log("Error in chat route:", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
