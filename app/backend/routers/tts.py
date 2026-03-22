import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.config import settings
from dependencies.auth import get_current_user
from schemas.auth import UserResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/tts", tags=["tts"])

MOSS_TTS_URL = "https://studio.mosi.cn/api/v1/audio/speech"
VOICE_ID = "2001286865130360832"


class TTSRequest(BaseModel):
    text: str


@router.post("/speak")
async def speak(
    data: TTSRequest,
    current_user: UserResponse = Depends(get_current_user),
):
    """Proxy text to Moss-TTS and return base64 WAV audio."""
    api_key = getattr(settings, "moss_tts_api_key", None)
    if not api_key:
        raise HTTPException(status_code=503, detail="TTS not configured (MOSS_TTS_API_KEY missing)")

    text = data.text.strip()[:500]
    if not text:
        raise HTTPException(status_code=400, detail="text is empty")

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                MOSS_TTS_URL,
                json={
                    "model": "moss-tts",
                    "text": text,
                    "voice_id": VOICE_ID,
                    "meta_info": False,
                    "sampling_params": {
                        "max_new_tokens": 512,
                        "temperature": 1.7,
                        "top_p": 0.8,
                        "top_k": 25,
                    },
                },
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
            )
            resp.raise_for_status()
            return resp.json()
    except httpx.HTTPStatusError as e:
        logger.warning(f"[TTS] upstream error {e.response.status_code}: {e.response.text}")
        raise HTTPException(status_code=502, detail=f"TTS upstream error: {e.response.status_code}")
    except Exception as e:
        logger.warning(f"[TTS] failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
