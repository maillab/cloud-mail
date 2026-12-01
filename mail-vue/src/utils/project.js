const upstream = 'maillab/cloud-mail'

export const projectRepositories = [
  { name: 'HChen-7419/cloud-mail', label: 'projectFork' },
  { name: upstream, label: 'projectUpstream' },
].map(repo => ({ ...repo, url: `https://github.com/${repo.name}` }))

export const upstreamReleasesUrl = `https://github.com/${upstream}/releases`
export const upstreamLatestReleaseApi = `https://api.github.com/repos/${upstream}/releases/latest`
