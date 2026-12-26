const handle = require('../server')
module.exports = (req,res) => {
  // Only the routed action is exposed. Static output is built separately.
  const action = req.url.split('?')[0].split('/').at(-1)
  req.url = '/api/' + action
  return handle(req,res)
}
