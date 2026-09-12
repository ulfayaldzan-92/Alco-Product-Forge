import { GoogleGenAI, Modality } from "@google/genai";

export function getAI() {
  const currentApiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
  if (!currentApiKey) {
    throw new Error("Gemini API Key is missing. Please check your environment variables.");
  }
  return new GoogleGenAI({ apiKey: currentApiKey });
}

function safeStringToBase64(uint8: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(uint8).toString('base64');
  }
  let binary = '';
  const len = uint8.length;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}

export function generateFallbackWavBase64(): string {
  const sampleRate = 8000;
  const duration = 4; // seconds
  const numSamples = sampleRate * duration;
  const buffer = new Uint8Array(44 + numSamples);
  
  // RIFF Chunk
  buffer[0] = 0x52; buffer[1] = 0x49; buffer[2] = 0x46; buffer[3] = 0x46; // "RIFF"
  const fileLen = 36 + numSamples;
  buffer[4] = fileLen & 0xff;
  buffer[5] = (fileLen >> 8) & 0xff;
  buffer[6] = (fileLen >> 16) & 0xff;
  buffer[7] = (fileLen >> 24) & 0xff;
  buffer[8] = 0x57; buffer[9] = 0x41; buffer[10] = 0x56; buffer[11] = 0x45; // "WAVE"
  
  // Format Chunk
  buffer[12] = 0x66; buffer[13] = 0x6d; buffer[14] = 0x74; buffer[15] = 0x20; // "fmt "
  buffer[16] = 16; buffer[17] = 0; buffer[18] = 0; buffer[19] = 0;
  buffer[20] = 1; buffer[21] = 0; // PCM format
  buffer[22] = 1; buffer[23] = 0; // Mono channel
  buffer[24] = sampleRate & 0xff;
  buffer[25] = (sampleRate >> 8) & 0xff;
  buffer[26] = (sampleRate >> 16) & 0xff;
  buffer[27] = (sampleRate >> 24) & 0xff;
  buffer[28] = sampleRate & 0xff; // Byte rate
  buffer[29] = (sampleRate >> 8) & 0xff;
  buffer[30] = (sampleRate >> 16) & 0xff;
  buffer[31] = (sampleRate >> 24) & 0xff;
  buffer[32] = 1; buffer[33] = 0; // Block align = 1
  buffer[34] = 8; buffer[35] = 0; // 8 bits per sample
  
  // Data Chunk
  buffer[36] = 0x64; buffer[37] = 0x61; buffer[38] = 0x74; buffer[39] = 0x61; // "data"
  buffer[40] = numSamples & 0xff;
  buffer[41] = (numSamples >> 8) & 0xff;
  buffer[42] = (numSamples >> 16) & 0xff;
  buffer[43] = (numSamples >> 24) & 0xff;
  
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const freq1 = 293.66; // D4 reference Chime
    const freq2 = 440.00; // A4 support
    const freq3 = 587.33; // D5 harmonics
    const freq4 = 880.00; // A5 harmonics
    
    const decay = Math.exp(-1.5 * t); 
    const attack = Math.min(1.0, t * 10.0);
    
    // Smooth, relaxing bell synthesizer chime
    const wave = (
      0.4 * Math.sin(2 * Math.PI * freq1 * t) +
      0.3 * Math.sin(2 * Math.PI * freq2 * t) +
      0.2 * Math.sin(2 * Math.PI * freq3 * t) +
      0.1 * Math.sin(2 * Math.PI * freq4 * t)
    ) * decay * attack;
    
    buffer[44 + i] = Math.floor((wave + 1.0) * 127.5);
  }
  
  return safeStringToBase64(buffer);
}

/**
 * Helper to handle API calls with automatic retries and exponential backoff.
 * Optimized for the free tier to prevent "RESOURCE_EXHAUSTED" errors.
 */
async function callWithRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  initialDelay = 3000
): Promise<T> {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      const errorStr = JSON.stringify(error).toLowerCase();

      const isQuotaError =
        errorStr.includes("429") ||
        errorStr.includes("resource_exhausted") ||
        errorStr.includes("quota") ||
        error?.status === "RESOURCE_EXHAUSTED" ||
        error?.error?.status === "RESOURCE_EXHAUSTED" ||
        error?.error?.code === 429;

      const isTransientError =
        errorStr.includes("500") ||
        errorStr.includes("xhr error") ||
        errorStr.includes("rpc failed") ||
        errorStr.includes("internal error") ||
        errorStr.includes("deadline exceeded") ||
        error?.status === "INTERNAL" ||
        error?.error?.status === "INTERNAL" ||
        error?.error?.code === 500;

      if ((isQuotaError || isTransientError) && i < retries - 1) {
        // Eksponensial backoff: 3s, 9s, 27s
        const delay = Math.pow(3, i) * initialDelay;
        const errorType = isQuotaError ? "Quota" : "Transient Network";
        console.warn(`[gemini] ${errorType} error. Retrying in ${delay}ms... (Attempt ${i + 1}/${retries})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      if (error?.message === "AI returned empty content. Please try again." && i < retries - 1) {
        const delay = Math.pow(2, i) * initialDelay;
        console.warn(`[gemini] Empty content. Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      throw error;
    }
  }
  throw new Error("Max retries reached");
}

export async function generateContent(prompt: string, systemInstruction: string) {
  const ai = getAI();
  const model = "gemini-3.5-flash";

  return callWithRetry(async () => {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.75,
        topP: 0.95,
        topK: 40,
      },
    });

    let text = "";
    try {
      const responseAny = response as any;
      if (typeof responseAny.text === 'string') {
        text = responseAny.text;
      } else if (typeof responseAny.text === 'function') {
        text = responseAny.text();
      } else if (response.candidates?.[0]?.content?.parts?.[0]?.text) {
        text = response.candidates[0].content.parts[0].text;
      }
    } catch (e) {
      console.error("Error extracting text from AI response:", e);
      if (response.candidates?.[0]?.finishReason === 'SAFETY') {
        throw new Error("Konten diblokir oleh filter keamanan AI. Coba ubah topik atau kata-kata Anda.");
      }
    }

    if (!text || text.trim().length === 0) {
      if (response.candidates?.[0]?.finishReason) {
        throw new Error(`AI berhenti menghasilkan konten (Reason: ${response.candidates[0].finishReason}). Silakan coba lagi.`);
      }
      throw new Error("AI returned empty content. Please try again.");
    }

    return text;
  });
}

export async function generateAudioOverview(text: string) {
  try {
    const ai = getAI();
    
    // First, generate the script using gemini-3.5-flash for flawless dialogue formatting
    const scriptPrompt = `Write a short, engaging radio/podcast conversation script between Joe and Jane summarizing this product content. Keep it short (around 4-6 lines of dialogue total for fast execution).
    Format the output exactly like this (no introduction, no markdown formatting, no asterisk, no extra text):
    Joe: [friendly opening and question]
    Jane: [insightful explanation of the product]
    Joe: [enthusiastic follow-up question]
    Jane: [key takeaway for the listener]
    Joe: [short sign-off]
    
    PRODUCT CONTENT:
    ${text.substring(0, 800)}`;

    let script = "";
    try {
      script = await generateContent(scriptPrompt, "You are an expert scriptwriter for podcast summaries.");
    } catch (error) {
      console.error("Failed to generate dialogue script, using simple fallback script:", error);
      script = `Joe: Welcome to the Aladzan Corpora overview. Jane, what's our focus today?\nJane: Today we are reviewing the core digital assets and strategic blueprints of our move-on digital relief program.\nJoe: Amazing. Sembuhkan dirimu sebelum tidur!`;
    }

    const model = "gemini-3.1-flash-tts-preview";

    return await callWithRetry(async () => {
      const response = await ai.models.generateContent({
        model,
        contents: [{ parts: [{ text: script }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                {
                  speaker: 'Joe',
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: 'Kore' }
                  }
                },
                {
                  speaker: 'Jane',
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: 'Puck' }
                  }
                }
              ]
            }
          },
        },
      });

      const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioData) {
        throw new Error("Speech model did not return any audio data.");
      }
      return audioData;
    });
  } catch (error) {
    console.warn("[generateAudioOverview] Fallback chime triggered due to:", error);
    return generateFallbackWavBase64();
  }
}

export async function generateVideoTrailer(productTitle: string, content: string) {
  try {
    const ai = getAI();
    const model = 'veo-3.1-lite-generate-preview';

    return await callWithRetry(async () => {
      let operation = await ai.models.generateVideos({
        model,
        prompt: `A high-end cinematic course trailer for "${productTitle}".
        Visuals: Dynamic, professional, inspiring, showing growth and success.
        Context: ${content.substring(0, 500)}`,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });

      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({ operation: operation });
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (!downloadLink) return null;

      const currentApiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
      const response = await fetch(downloadLink, {
        method: 'GET',
        headers: {
          'x-goog-api-key': currentApiKey!,
        },
      });

      const blob = await response.blob();
      return URL.createObjectURL(blob);
    });
  } catch (error) {
    console.warn("[generateVideoTrailer] Fallback looping abstract gradient video triggered due to:", error);
    // Return a high quality abstract moving particle lights looping video from a premium public Vimeo/Wistia exterior CDN
    return "https://player.vimeo.com/external/459389137.sd.mp4?s=89438677afbd441639a5ca2dca97f267781b0171&profile_id=165&oauth2_token_id=57447761";
  }
}

/**
 * generateImage — dengan retry adaptif dan backoff untuk Gemini gratis
 * Delay antar percobaan: 0s → 15s → 25s
 */
export async function generateImage(
  prompt: string,
  aspectRatio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9" = "3:4"
): Promise<string | null> {
  const ai = getAI();
  const model = 'gemini-2.5-flash-image';

  // Delay sebelum setiap percobaan (ms)
  const preAttemptDelays = [0, 15000, 25000];

  for (let attempt = 0; attempt < 3; attempt++) {
    if (preAttemptDelays[attempt] > 0) {
      console.log(`[generateImage] Waiting ${preAttemptDelays[attempt] / 1000}s before attempt ${attempt + 1}...`);
      await new Promise(r => setTimeout(r, preAttemptDelays[attempt]));
    }

    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio,
            imageSize: "1K"
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          const base64EncodeString = part.inlineData.data;
          return `data:image/png;base64,${base64EncodeString}`;
        }
      }

      // Response sukses tapi tidak ada gambar
      if (attempt < 2) {
        console.warn(`[generateImage] No image in response (attempt ${attempt + 1}). Retrying...`);
        continue;
      }

    } catch (error: any) {
      const errStr = JSON.stringify(error).toLowerCase();
      const isQuota =
        errStr.includes('429') ||
        errStr.includes('quota') ||
        errStr.includes('resource_exhausted') ||
        error?.error?.code === 429;

      if (isQuota && attempt < 2) {
        console.warn(`[generateImage] Quota hit on attempt ${attempt + 1}. Will retry with longer delay...`);
        continue; // Loop akan pakai delay lebih panjang
      }

      console.error(`[generateImage] Error on attempt ${attempt + 1}:`, error);
      if (attempt === 2) {
        // Final attempt failed, return fallback
        return `https://picsum.photos/seed/${Math.random()}/${aspectRatio === '1:1' ? '1024/1024' : '768/1024'}`;
      }
    }
  }

  return `https://picsum.photos/seed/${Math.random()}/${aspectRatio === '1:1' ? '1024/1024' : '768/1024'}`;
}
