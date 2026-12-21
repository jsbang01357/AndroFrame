from __future__ import annotations

from datetime import date

from app.core.metrics import bias, mae, median_absolute_error, rmse
from app.core.pk import regimen_to_legacy_dict
from app.schemas.profile import PatientProfile
from app.schemas.regimen import Regimen
from app.schemas.simulation import SimulationRequest
from app.schemas.validation import ValidationInputRow, ValidationMetrics, ValidationResponse, ValidationResultRow
from app.services.simulation_service import simulate


def _default_profile() -> PatientProfile:
    return PatientProfile()


def _days_since_last_dose(row: ValidationInputRow) -> float:
    if row.days_since_last_dose is not None:
        return float(row.days_since_last_dose)
    if row.last_dose_date and row.lab_date:
        return float((row.lab_date - row.last_dose_date).days)
    raise ValueError(f"Row {row.study_id} needs either days_since_last_dose or both last_dose_date and lab_date")


def _stop_day(row: ValidationInputRow, origin: date | None) -> float | None:
    if row.stop_date and row.lab_date and origin:
        return float((row.stop_date - origin).days)
    return None


def validate_rows(rows: list[ValidationInputRow]) -> ValidationResponse:
    result_rows: list[ValidationResultRow] = []
    observed_values: list[float] = []
    predicted_values: list[float] = []

    for row in rows:
        days_since_last_dose = _days_since_last_dose(row)
        regimen = Regimen(
            drug_name=row.drug_name,
            route=row.route,
            dose_mg=row.dose_mg,
            interval_days=row.interval_days,
        )
        request = SimulationRequest(
            profile=row.profile or _default_profile(),
            regimens=[regimen],
            days=max(2, int(days_since_last_dose) + 2),
            resolution=24,
            stop_day=_stop_day(row, row.last_dose_date),
            unit="ng/dL",
        )
        response = simulate(request)
        closest_idx = min(range(len(response.t_days)), key=lambda idx: abs(response.t_days[idx] - days_since_last_dose))
        predicted = response.concentration_ng_dl[closest_idx]
        error = predicted - row.observed_t_ng_dl

        observed_values.append(row.observed_t_ng_dl)
        predicted_values.append(predicted)
        result_rows.append(
            ValidationResultRow(
                study_id=row.study_id,
                observed_t_ng_dl=row.observed_t_ng_dl,
                predicted_t_ng_dl=predicted,
                error=error,
                absolute_error=abs(error),
                days_since_last_dose=days_since_last_dose,
                drug_name=row.drug_name,
                dose_mg=row.dose_mg,
                interval_days=row.interval_days,
                route=row.route,
            )
        )

    metrics = ValidationMetrics(
        n=len(result_rows),
        mae=mae(observed_values, predicted_values),
        rmse=rmse(observed_values, predicted_values),
        bias=bias(observed_values, predicted_values),
        median_absolute_error=median_absolute_error(observed_values, predicted_values),
    )
    return ValidationResponse(rows=result_rows, metrics=metrics)
