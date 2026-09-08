"""Request/response models for the embedding endpoint. The sidecar is a thin,
stateless proxy over Pinecone Inference --- it owns the vendor key and nothing
else; Nest owns storage, weighting and ranking."""
from pydantic import BaseModel, Field


class EmbedRequest(BaseModel):
    # Order is meaningful: the response zips back onto this list.
    texts: list[str] = Field(min_length=1, max_length=96)
    # "passage" for stored documents (jobs, seeker profiles), "query" for
    # search-side vectors. The model is asymmetric; mixing the two quietly
    # degrades similarity.
    input_type: str = "passage"


class EmbedResponse(BaseModel):
    model: str
    dimension: int
    vectors: list[list[float]]
