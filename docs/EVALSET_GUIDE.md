# Reading Evaluation Set Guide

As of November 25, 2026 | Written by Julie (organized with Claude)

*Real reports are handled only inside the pilot server with member consent and are never kept separately in an evaluation set folder. Originals are destroyed within 30 days after the note is released. This repository holds only formats, tools, and synthetic examples.*

## At a glance

The current 100% reading accuracy is based on 40 synthetic reports we made ourselves. Before the pilot, silent errors by critical error type are measured on synthetic reports and photographed versions that resemble real forms; during the pilot, error counts on the real form are tallied from reviewer correction records. We built the gold label format, grader, and photo generation tool for this.

- Each report is one folder, holding `case.json` (form, capture method, basic member information) and `gold.json` (the correct answers)
- `node server/evalset.js <folder> --live` runs the real model and tallies caught errors and silent errors separately by critical error type
- `tools/capture_variants.py`, which makes 2 photographed versions from one scan, measures accuracy by capture condition
- The grader was validated with the 40 synthetic cases and 3,549 injected errors (99.8% classification match)

## 1. Collection

| Item | Contents |
| --- | --- |
| Source | Synthetic reports (the 40 evaluation cases, and synthetic forms modeled on public templates or blank forms). Real member reports are never made into evaluation set folders |
| Forms | Split by each form actually in use: hospital comprehensive checkup, national health screening, women's detailed checkup, etc. (`form` in `case.json`) |
| Format | Make each of a paper scan (300dpi), the original PDF, and a phone photo (`capture`: `scan`, `pdf`, `photo`) |
| Size | At least 10 per form and 50+ originals overall; 150+ with generated photos |
| Storage | The synthetic evaluation set lives in the repository. Real reports never leave the pilot server (no laptops, messengers, or email) |

- When no silent critical errors appear, the 95% upper bound on the true error rate is roughly 3 divided by the number of cases. With 150 cases you can claim about 2%, and with 300 about 1%
- Report images are what gets read, so they stay as originals, but gold labels and result files never contain names, resident registration numbers, or contact details
- Accuracy on the real form is tallied during the pilot by counting rows reviewers corrected (value edits, deletions, additions) by error type. Only figures that can't identify individuals are kept, and originals are destroyed within 30 days (the tally feature is planned)
- Errors reviewers miss drop out of the tally, so review is done by comparing line by line with the original
- Keeping real reports as an evaluation set would require adding a new optional item to the consent text and another legal review. Using the results in a paper or conference makes it research and requires IRB review

## 2. Writing gold labels

### Format

| File | Field | Contents |
| --- | --- | --- |
| `case.json` | `id`, `form`, `capture`, `dataClass`, `member`, `pages` | Synthetic uses `dataClass: "synthetic"`. `phi` folders are never run on the real model (the server refuses). `member` is birth country, birth year and month, sex, year of immigration |
| `gold.json` | `exam_date` | This checkup's date (YYYY-MM-DD) |
| | `items[]` | `key`, `value`, `unit`, `flag`, `date`, `past[]` |
| | `readings[]` | Expected ICD-10-CM codes for each reading text item (`key`, `codes`) |

- `key` uses the `RD_CANON` and `RD_REF` lists in `src/reader.js`. Tests not on the list are not written down (not graded)
- Synthetic examples can be made with `node server/evalset.js --export-synthetic <folder>`

### Rules

| Target | How to write it |
| --- | --- |
| Values | Exactly the number printed in this checkup's column. Units and reference flags (H, L, positive) also as printed |
| Earlier result columns | Write the date and value for each column in `past`. Never use them as the current value |
| Tests with only past history | Write that test's date in `date` and put it on its own line |
| Negative and positive | Exactly the printed wording and index (e.g. `음성 (0.33)`, "negative (0.33)") |
| Reading text | The full text of endoscopy, ultrasound, imaging, and cytology readings. Grades (BI-RADS, K-TIRADS, Lung-RADS, C category) and sizes exactly as written |
| Expected codes | Write the ICD-10-CM that should be attached to the reading text in `readings`. Confirmed by the advisory physician |

- Two people label independently, and the advisory physician decides where they differ. The agreement rate between the two is recorded too
- Labeling is finished before looking at model output. Never change the gold answers after seeing model results

## 3. Making photographed versions

```sh
python -I tools/capture_variants.py <evaluation set folder>
```

| Generated folder | Conditions |
| --- | --- |
| `<id>_photo` | Photographed on a desk. Slight tilt and perspective, uneven lighting, mild blur (the same look as `evals/render.py`) |
| `<id>_photo_hard` | Hand-held photo. Larger tilt and perspective, shadows, glare, low resolution, heavy compression |

- The gold answers (`gold.json`) are copied as is, since the answers stay the same when the camera changes
- Photos actually uploaded by members take priority over generated ones

## 4. Running and grading

```sh
# Read synthetic reports with the real model (results are kept as output.json in each folder)
ANSIM_LLM=anthropic ANSIM_AS_OF=<checkup reference date> node server/evalset.js <folder> --live --out results.json

# Regrade from saved output.json (when only the rules or the grader changed)
node server/evalset.js <folder> --out results.json
```

| Metric | Contents |
| --- | --- |
| `fieldAccuracy` | Share of gold items read correctly |
| `byType` | Total, caught (flagged for review), and silent counts by error type |
| `silentCritical` | Number of critical errors on items used in the plan that passed with no review flag |
| `reportsWithSilentCritical` | Number of reports with at least one silent critical error |
| `plansSame` | Number of reports where the guidance built from the gold answers matches the guidance built from the reading |
| `byCapture` | The metrics above broken out by scan, PDF, photo, and hard photo |

## 5. Critical error types

| Type | Definition | Grading rule |
| --- | --- | --- |
| `numeric` value misread | Misreads the magnitude, decimal point, or last digit | The number differs from the gold answer |
| `unit` unit mix-up | Mistakes an SI unit value for a US unit | Converting from SI gives the gold answer, and the report uses SI units or has no unit |
| `polarity` negative/positive flip | Reads negative as positive or positive as negative | The negative/positive wording differs from the gold answer |
| `grade` grade misread | Misreads BI-RADS, K-TIRADS, Lung-RADS, C category, or size | The grade code or size differs from the gold answer |
| `column` earlier result column confusion | Reads an earlier checkup column's value as the current value | The value equals one of the gold answer's `past` entries |
| `omission` omission | Fails to read a result that is on the report | A gold item is missing from the reading |
| `date` checkup date error | Misreads the checkup date | Not counted as critical; tallied separately |
| `extra` nonexistent result | Makes up a result not on the report | Tallied separately |
| `finding_code` missing code | The expected ICD-10-CM isn't attached to the reading text | Tallied separately |

- Value, unit, negative/positive, grade, earlier column, and omission errors on items used in the plan (`RD_CRIT`) count as critical errors
- Errors with a review flag (out of range, low confidence, cross-check mismatch, second-pass correction) are "caught"; otherwise they are "silent"

## 6. Decision criteria

| Decision | Criteria |
| --- | --- |
| Starting the pilot | Measurement on each synthetic form is complete and error cases have been reviewed. The pilot runs in shadow mode (review of every case) |
| Considering a switch to gated | 0 silent critical errors per capture method, 99%+ guidance match, 150+ cases measured. For the real form, the same criteria are checked through the review record tally |
| Recording a switch to gated | Who approved it and with what results is recorded in `ANSIM_GATED_SIGNOFF`. Without it, the server won't start in gated mode |

## 7. Grader validation status

| Check | Command | Result |
| --- | --- | --- |
| Correct readings | `node server/evalset_check.js` | 0 errors on all 40 synthetic cases |
| Injected error classification | Same | 3,542 of 3,549 (99.8%) classified as the injected type. The other 7 are indistinguishable cases, such as a misread value that happens to equal an earlier result |
| Saved real-model readings | Same | All 4 demo samples (109 items) match the gold answers, 0 silent critical errors |
