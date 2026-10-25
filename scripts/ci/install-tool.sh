#!/usr/bin/env bash
# Install a pinned CI tool into /usr/local/bin after verifying its checksum.
#   install-tool.sh gitleaks 8.21.2
# gitleaks is checked against the checksums file published with the same release.
# (The Terraform and tfsec recipes went with the Terraform; see the git tag aws-infra-archive-2026-10-25.)
set -euo pipefail
tool="${1:?tool}"
version="${2:?version}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
case "$tool" in
  gitleaks)
    base="https://github.com/gitleaks/gitleaks/releases/download/v${version}"
    asset="gitleaks_${version}_linux_x64.tar.gz"
    curl -fsSLO "$base/$asset"
    curl -fsSLO "$base/gitleaks_${version}_checksums.txt"
    grep " ${asset}\$" "gitleaks_${version}_checksums.txt" | sha256sum -c -
    tar -xzf "$asset" gitleaks
    install gitleaks /usr/local/bin/gitleaks
    ;;
  *)
    echo "install-tool: no pinned recipe for $tool $version" >&2
    exit 1
    ;;
esac
"$tool" --version 2>/dev/null || "$tool" version
