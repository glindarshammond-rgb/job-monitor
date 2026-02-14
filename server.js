const express = require('express');
    const nodemailer = require('nodemailer');
    const puppeteer = require('puppeteer');
    const multer = require('multer');
    const pdfParse = require('pdf-parse');
    const cron = require('node-cron');
    const bodyParser = require('body-parser');
    const cors = require('cors');

    const app = express();
    const PORT = process.env.PORT || 3000;

    app.use(bodyParser.json());
    app.use(cors());
    app.use(express.static('public'));

    const storage = multer.memoryStorage();
    const upload = multer({ storage });

    const jobSites = [
      'https://example.com/jobs',
      'https://another-example.com/careers'
    ];

    const userEmail = process.env.EMAIL || 'your-email@example.com';
    const emailPassword = process.env.EMAIL_PASSWORD || 'your-email-password';

    let previousJobs = {};
    let userSkills = [];

    async function checkJobSites() {
      const browser = await puppeteer.launch({ 
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });
      const page = await browser.newPage();

      for (const site of jobSites) {
        try {
          await page.goto(site, { waitUntil: 'networkidle2' });
          const jobs = await page.evaluate(() => {
            const jobElements = document.querySelectorAll('.job-listing');
            return Array.from(jobElements).map(job => ({
              title: job.querySelector('h2').textContent,
              link: job.querySelector('a').href,
              description: job.querySelector('.description').textContent
            }));
          });

          const newJobs = jobs.filter(job => {
            if (!previousJobs[site]) return true;
            return !previousJobs[site].some(prevJob => prevJob.title === job.title);
          });

          if (newJobs.length > 0) {
            await sendEmailNotification(site, newJobs);
          }

          previousJobs[site] = jobs;
        } catch (error) {
          console.error(\`Error checking \${site}: \${error}\`);
        }
      }

      await browser.close();
    }

    async function sendEmailNotification(site, newJobs) {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: userEmail,
          pass: emailPassword
        }
      });

      const mailOptions = {
        from: userEmail,
        to: userEmail,
        subject: \`New jobs available at \${site}\`,
        html: \`
          <h2>New Jobs Available</h2>
          <p>\${newJobs.length} new jobs found at \${site}:</p>
          <ul>
            \${newJobs.map(job => \`
              <li>
                <a href="\${job.link}">\${job.title}</a>
                <p>\${job.description}</p>
              </li>
            \`).join('')}
          </ul>
        \`
      };

      transporter.sendEmail(mailOptions, (error, info) => {
        if (error) {
          console.error('Error sending email:', error);
        } else {
          console.log('Email sent:', info.response);
        }
      });
    }

    async function parseCV(buffer) {
      const pdfData = await pdfParse(buffer);
      const text = pdfData.text.toLowerCase();

      const skills = [
        'javascript', 'python', 'react', 'node', 'java', 'c++',
        'sql', 'mongodb', 'aws', 'docker', 'kubernetes'
      ];

      const matchedSkills = skills.filter(skill => text.includes(skill));
      userSkills = matchedSkills;
      return matchedSkills;
    }

    app.post('/upload-cv', upload.single('cv'), async (req, res) => {
      if (!req.file) {
        return res.status(400).send('No file uploaded');
      }

      try {
        const skills = await parseCV(req.file.buffer);
        res.json({ message: 'CV uploaded successfully', skills });
      } catch (error) {
        console.error('Error parsing CV:', error);
        res.status(500).send('Error parsing CV');
      }
    });

    app.post('/add-job-site', (req, res) => {
      const { url } = req.body;
      if (url) {
        jobSites.push(url);
        res.json({ message: 'Job site added', jobSites });
      } else {
        res.status(400).send('URL is required');
      }
    });

    app.get('/skills', (req, res) => {
      res.json({ skills: userSkills });
    });

    cron.schedule('0 9 * * *', checkJobSites);

    app.listen(PORT, () => {
      console.log(\`Server running on port \${PORT}\`);
    });
