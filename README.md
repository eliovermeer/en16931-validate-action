# FacturNorm EN 16931 E-Invoice Validator (GitHub Action)

[![XRechnung 3.0](https://facturnorm.com/api/badge?standard=xrechnung)](https://facturnorm.com/en/validate)
[![EN 16931](https://facturnorm.com/api/badge?standard=en16931)](https://facturnorm.com/en/developers)
[![Factur-X 1.09](https://facturnorm.com/api/badge?standard=facturx)](https://facturnorm.com/fr/validate)

Validate **XRechnung 3.0 (KoSIT)**, **ZUGFeRD 2.5**, **Factur-X 1.09 (XP Z12-012)**, **EN 16931**, and **Peppol BIS Billing 3.0** XML or hybrid PDF/A-3 test invoices automatically inside Pull Requests and CI workflows.

Zero npm dependencies (`node20`), runs checks exclusively on EU servers with immediate zero-retention deletion, writes GitHub Actions inline `::error` annotations with links to fix guides (`https://facturnorm.com/en/errors/<slug>`), and publishes a Step Summary table.

## Quickstart

```yaml
name: Validate EN 16931 Invoices
on: [pull_request]

jobs:
  einvoice-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: eliovermeer/en16931-validate-action@v1
        with:
          files: "sample-invoices/*.xml"
          mode: "auto"
          locale: "en"
          fail-on-error: "true"
```

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `files` | `sample-invoices/*.xml` | Comma-separated file paths or glob patterns (`fixtures/*.xml`, `**/*.xml`). |
| `mode` | `auto` | Profile override (`auto`, `xrechnung`, `zugferd`, `facturx`). |
| `locale` | `en` | Fix guide & message language (`en`, `de`, `fr`). |
| `fail-on-error` | `true` | Fail the CI step if any invoice has fatal EN 16931 / Schematron errors. |
| `max-files` | `10` | Cap files per run (public endpoint includes 20 free requests/day/IP). |
| `api-url` | `https://facturnorm.com/api/validate` | Validation endpoint URL. |

## Outputs

| Output | Description |
| :--- | :--- |
| `total` | Total files checked |
| `passed` | Valid files (`errorCount == 0`) |
| `failed` | Invalid or errored files |
| `status` | `pass` or `fail` |

## Related Developer Tools

- **Developer Hub & OpenAPI 3.1**: [https://facturnorm.com/en/developers](https://facturnorm.com/en/developers)
- **Official MCP Registry**: `com.facturnorm/en16931-mcp` (`https://facturnorm.com/api/mcp`)
- **MIT Test Corpus (100 Fixtures)**: [eliovermeer/facturnorm-en16931-test-invoices](https://github.com/eliovermeer/facturnorm-en16931-test-invoices)

## Scope & Legal Boundaries

FacturNorm performs technical EN 16931 norm validation only. It is **not** a French accredited Plateforme Agréée (PA / PDP), **not** a Peppol Access Point, **not** a statutory GoBD or 10-year archive, and **not** tax, accounting, or legal advice.

## License

MIT — FacturNorm ([facturnorm.com](https://facturnorm.com), SINOEV LTD).
