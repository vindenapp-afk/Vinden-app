# Vinden Verification Scoring System

> All scoring is deterministic and computed on the backend.
> The LLM only extracts signals (classification, complexity, authors, text, etc.) and **never calculates final scores**.

---

## 1. Ownership Score (0–0.6)

**Maximum:** `0.6`

### Name Matching

Names are normalized (lowercase, diacritics removed, tokenized).

Similarity:

```
token-set ratio = |A ∩ B| / max(|A|, |B|)
```

Example:

```
"Harsh"
"Harsh Jha"
→ score = 1.0
```

Threshold:

```
NAME_MATCH_THRESHOLD = 0.8
```

### GitHub Weights

| Signal              | Score |
| ------------------- | ----: |
| Email match         |  0.35 |
| Name match          |  0.15 |
| PDF metadata author |  0.30 |
| PDF byline author   |  0.30 |

```
ownership = min(0.6, sum(weights))
```

### Google Docs / Slides Weights

| Signal             | Score |
| ------------------ | ----: |
| Owner email        |  0.35 |
| Owner display name |  0.25 |
| In-document byline |  0.15 |

```
ownership = min(0.6, sum(weights))
```

---

## 2. Source Score (0–1)

### GitHub

| Condition         | Score |
| ----------------- | ----: |
| Repository exists |  0.60 |
| Not a fork        |  0.20 |
| Not archived      |  0.10 |
| License OR README |  0.10 |

Maximum:

```
source = 1.0
```

---

## 3. Activity Score (0–1)

### GitHub

**Process**

```
diversity = uniqueFirstWords / commitCount

process =
    0.5 × min(1, commitCount / 40)
  + 0.5 × min(1, diversity / 0.5)
```

**Timeline**

```
burst = (max commits in any 1-hour window) / totalCommits

if burst > 0.8 (and commits ≥ 5):
    timeline = 0.15
else:
    timeline = min(1, spreadDays / 30)
```

**Final Activity**

```
activity = clamp01(
    0.5 × process
  + 0.5 × timeline
)
```

If repository cloning fails:

```
activity = 0.15
```

### PDF / Google Drive

```
activity =
    revisionGapScore
  + 0.10 (methodology)
  + 0.10 (references)

clamped to [0, 1]
```

---

## 4. Verification Confidence (0–100)

**Weights**

```
source    = 0.35
ownership = 0.40
activity  = 0.25
```

**Formula**

```
confidence = min(
    84,
    round(
        100 × (
            0.35 × source
          + 0.40 × ownership
          + 0.25 × activity
        )
    )
)
```

**Constants**

```
MAX_CONFIDENCE     = 84
VERIFIED_THRESHOLD = 60
```

A work is marked **Verified** only if:

```
confidence ≥ 60
```

---

## 5. Work Score (0–100)

Independent of verification confidence.

### Complexity

| Level        | Score |
| ------------ | ----: |
| Basic        |    45 |
| Intermediate |    70 |
| Advanced     |    90 |

### Completeness

**GitHub** — each contributes **25 points**:

- README
- Recently pushed
- Homepage
- Not forked & not archived

Maximum:

```
100
```

**PDF / Google Drive** — each contributes **25 points**:

- Abstract
- References
- Methodology
- ≥ 6 pages

Maximum:

```
100
```

### Final Work Score

**Weights**

```
complexity   = 0.55
completeness = 0.45
```

**Formula**

```
workScore = round(
    0.55 × complexityScore
  + 0.45 × completeness
)
```

---

## 6. Skill Score (0–100)

Unlike other metrics, this is **LLM-generated**.

The model scores every claimed or detected skill based on the project/document digest. No deterministic formula exists.

Threshold:

```
VERIFIED_SKILL_MIN_SCORE = 61
```

Only skills with:

```
score ≥ 61
```

are retained.

Maximum stored per work:

```
MAX_WORK_SKILLS = 10
```

---

## Overall Flow

```
Raw Asset
    │
    ▼
LLM Extraction
(classification, complexity, authors, text, skills)
    │
    ▼
Backend Scoring
├── Ownership (0–0.6)
├── Source (0–1)
├── Activity (0–1)
├── Confidence (0–84)
├── Work Score (0–100)
└── Skill Scores (LLM)
```
