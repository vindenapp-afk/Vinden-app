#!/usr/bin/env bash
# Install a pinned CI tool into /usr/local/bin after verifying its checksum.
#   install-tool.sh terraform 1.9.8 | gitleaks 8.21.2 | tfsec 1.28.11
# Terraform's and tfsec's checksums are pinned here; gitleaks is checked against
# the checksums file published with the same release.
set -euo pipefail

tool="${1:?tool}"
version="${2:?version}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"

case "$tool:$version" in
  terraform:1.9.8)
    curl -fsSLo terraform.zip "https://releases.hashicorp.com/terraform/${version}/terraform_${version}_linux_amd64.zip"
    echo "186e0145f5e5f2eb97cbd785bc78f21bae4ef15119349f6ad4fa535b83b10df8  terraform.zip" | sha256sum -c -
    unzip -o -q terraform.zip terraform
    install terraform /usr/local/bin/terraform
    ;;
  gitleaks:*)
    base="https://github.com/gitleaks/gitleaks/releases/download/v${version}"
    asset="gitleaks_${version}_linux_x64.tar.gz"
    curl -fsSLO "$base/$asset"
    curl -fsSLO "$base/gitleaks_${version}_checksums.txt"
    grep " ${asset}\$" "gitleaks_${version}_checksums.txt" | sha256sum -c -
    tar -xzf "$asset" gitleaks
    install gitleaks /usr/local/bin/gitleaks
    ;;
  tfsec:1.28.11)
    # Pinned: the release's versioned checksums file lists only the .tar.gz
    # archives; this is the raw binary's hash (from its tfsec_checksums.txt).
    curl -fsSLO "https://github.com/aquasecurity/tfsec/releases/download/v${version}/tfsec-linux-amd64"
    echo "18e2f947a4f0ec74bf6db07245fc81f83930835ef1b5d51d2d5152a6548b5e45  tfsec-linux-amd64" | sha256sum -c -
    install tfsec-linux-amd64 /usr/local/bin/tfsec
    ;;
  *)
    echo "install-tool: no pinned recipe for $tool $version" >&2
    exit 1
    ;;
esac

"$tool" --version 2>/dev/null || "$tool" version
