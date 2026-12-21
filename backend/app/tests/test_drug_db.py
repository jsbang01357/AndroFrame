from app.core.drug_db import (
    ANALYTE_PROFILE,
    DRUG_DB,
    PRIMARY_ROUTE_TYPES,
    ROUTE_CONSTANTS,
    get_drug_info,
    get_drug_list_by_type,
    is_depot_undecanoate,
)


def test_expected_drugs_exist() -> None:
    assert "Testosterone Enanthate (IM)" in DRUG_DB
    assert "Testosterone Gel 1%" in DRUG_DB
    assert "Oral Testosterone Undecanoate" in DRUG_DB


def test_drug_db_is_testosterone_only() -> None:
    assert all("Testosterone" in name for name in DRUG_DB)
    assert all(drug.type in PRIMARY_ROUTE_TYPES for drug in DRUG_DB.values())


def test_route_constants_exist() -> None:
    assert ROUTE_CONSTANTS["Injection"] > 0
    assert ROUTE_CONSTANTS["Oral"] > 0


def test_all_drugs_have_required_fields() -> None:
    drug = get_drug_info("Testosterone Enanthate (IM)")
    assert drug.half_life > 0
    assert drug.default_dose > 0
    assert drug.default_dose <= drug.max_safe_dose
    assert drug.risk_level in {"LOW", "MEDIUM", "HIGH", "CRITICAL"}


def test_analyte_profile_is_ng_dl() -> None:
    assert ANALYTE_PROFILE["base_unit"] == "ng/dL"
    assert ANALYTE_PROFILE["alt_unit"] == "nmol/L"
    assert ANALYTE_PROFILE["target_min"] < ANALYTE_PROFILE["target_max"]


def test_get_drug_list_by_type() -> None:
    assert "Testosterone Gel 1%" in get_drug_list_by_type("Transdermal")
    assert get_drug_list_by_type("Not A Route") == []


def test_depot_detection() -> None:
    assert is_depot_undecanoate("Testosterone Undecanoate (Long-acting IM)", "Injection")
    assert not is_depot_undecanoate("Oral Testosterone Undecanoate", "Oral")
    assert not is_depot_undecanoate("Testosterone Enanthate (IM)", "Injection")
