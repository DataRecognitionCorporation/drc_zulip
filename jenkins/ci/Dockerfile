# The drc/jenkins/zulip-ci image that drc_12.x Jenkins test runs use:
# upstream's CI image (tools/ci/Dockerfile, passed in as BASE_IMAGE) with
# everything tools/provision installs outside the checkout already in place,
# so each run's provisioning reuses it instead of downloading it again.
#
# jenkins/ci/Jenkinsfile builds it from the repository root:
#   docker build tools/ci --build-arg=BASE_IMAGE=ubuntu:24.04 --tag=zulip-ci-base
#   docker build . --file=jenkins/ci/Dockerfile --build-arg=BASE_IMAGE=zulip-ci-base

ARG BASE_IMAGE
FROM $BASE_IMAGE

# drc_jenkins runs the zulip-ci pod as uid 1000, so the github user that
# upstream's image creates needs that uid to own its home directory.
# Ubuntu 24.04 images ship an ubuntu user and group with uid and gid 1000;
# remove them first so the ids are free.
USER root
RUN if id -u ubuntu >/dev/null 2>&1; then userdel --remove ubuntu; fi \
  && groupmod --gid 1000 github \
  && usermod --uid 1000 --gid 1000 github \
  && chown -R github:github /home/github
USER github

# Chrome for Puppeteer needs libasound.so.2. On Ubuntu 22.04 the JRE that
# tools/provision installs depended on it; on 24.04 nothing installs it.
RUN sudo apt-get update \
  && sudo apt-get install --yes --no-install-recommends libasound2t64 \
  && sudo rm -rf /var/lib/apt/lists/*

# The uv cache is in the image and the virtualenv is in the Jenkins
# workspace, which are different filesystems, so uv can't hardlink.
ENV UV_LINK_MODE=copy

# Provision a throwaway copy of the checkout as the test suite does, then
# delete it. What remains is what provisioning installs outside the checkout:
# apt packages, tools under /usr/local and /srv, and the pnpm, uv, and
# Puppeteer caches under /home/github.
RUN --mount=type=bind,target=/tmp/source \
  cp -R /tmp/source /tmp/zulip \
  && cd /tmp/zulip \
  && GITHUB_ACTIONS=true tools/ci/setup-backend --skip-dev-db-build \
  && sudo rm -rf /tmp/zulip
