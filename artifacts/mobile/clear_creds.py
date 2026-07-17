import pexpect
import sys

child = pexpect.spawn('npx eas-cli credentials', encoding='utf-8')
child.logfile = sys.stdout

child.expect('Which build profile do you want to configure', timeout=30)
child.sendline('\r') # production

child.expect('Do you want to log in to your Apple account', timeout=30)
child.sendline('y\r')

try:
    child.expect('Apple ID', timeout=10)
    child.sendline('prepassistai@gmail.com\r')
except:
    pass

child.expect('What do you want to do', timeout=30)
child.sendline('\x1b[B\x1b[B\x1b[B\r') # down arrow 3 times to 'Distribution Certificate: Delete one from your account'

try:
    child.expect('Select a certificate to delete', timeout=10)
    child.sendline('\r')
    child.expect('Delete this certificate', timeout=10)
    child.sendline('y\r')
except:
    pass

child.expect('What do you want to do', timeout=30)
child.sendline('\x1b[B\x1b[B\x1b[B\x1b[B\r') # down arrow 4 times to 'Provisioning Profile: Delete one from your project'

try:
    child.expect('Delete the provisioning profile', timeout=10)
    child.sendline('y\r')
except:
    pass

child.expect('What do you want to do', timeout=30)
child.sendline('e\r') # just exit or kill
