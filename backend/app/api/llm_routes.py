"""Phase 4: natural-language scenario drafts. Talks to the configured LLM server; never runs a scenario."""

from fastapi import APIRouter, HTTPException

from app import schemas
from app.services import llm_scenarios as llm

router = APIRouter(prefix="/api/stress")


@router.get("/parse/status", response_model=schemas.ScenarioParseStatus)
def parse_status() -> schemas.ScenarioParseStatus:
    return schemas.ScenarioParseStatus(**llm.status())


@router.post("/parse", response_model=schemas.ScenarioParseOut)
def parse(body: schemas.ScenarioParseIn) -> schemas.ScenarioParseOut:
    """Translate text into a draft custom scenario for review in the builder. Returns no P&L."""
    try:
        res = llm.parse(body.text)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except llm.RateLimited as e:
        raise HTTPException(status_code=429, detail=str(e)) from e
    except llm.LLMUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except llm.LLMTimeout as e:
        raise HTTPException(status_code=504, detail=str(e)) from e
    except llm.LLMBadOutput as e:
        raise HTTPException(status_code=502, detail=f"{e} Try rephrasing, or use the manual builder.") from e
    return schemas.ScenarioParseOut(
        scenario=res.scenario, interpretation=res.interpretation, warnings=res.warnings
    )
