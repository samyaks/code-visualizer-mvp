// Code Visualizer Backend Server
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize Claude client
const anthropic = new Anthropic({
  apiKey: process.env.CLAUDE_API_KEY,
});

// Middleware
app.use(cors());
app.use(express.json());

// Storage
const PROJECTS_DIR = path.join(__dirname, 'projects');

// Ensure projects directory exists
async function initializeStorage() {
  try {
    await fs.mkdir(PROJECTS_DIR, { recursive: true });
    console.log('📁 Projects directory ready');
  } catch (error) {
    console.error('❌ Failed to create projects directory:', error);
  }
}

// Storage for SSE connections
const projectConnections = {};

// API Routes

// Create new project
app.post('/api/projects', async (req, res) => {
  try {
    const { userPrompt } = req.body;

    if (!userPrompt) {
      return res.status(400).json({ error: 'User prompt is required' });
    }

    const projectId = uuidv4();
    const project = {
      id: projectId,
      userPrompt,
      createdAt: new Date().toISOString(),
      files: {},
      commits: [],
      userFeedback: {},
      visualization: {
        fileTree: [],
        connections: [],
        highlights: []
      }
    };

    await saveProject(projectId, project);

    console.log(`🚀 Created project ${projectId}: "${userPrompt}"`);

    res.json({
      projectId,
      message: 'Project created successfully',
      project: project
    });

  } catch (error) {
    console.error('❌ Error creating project:', error);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// Get project details
app.get('/api/projects/:projectId', async (req, res) => {
  try {
    const { projectId } = req.params;
    const project = await loadProject(projectId);

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    res.json(project);
  } catch (error) {
    console.error('❌ Error loading project:', error);
    res.status(500).json({ error: 'Failed to load project' });
  }
});

// Start AI building process
app.post('/api/projects/:projectId/build', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { request } = req.body;

    const project = await loadProject(projectId);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    console.log(`🤖 Starting AI build for project ${projectId}: "${request}"`);

    // Start the AI building process (async)
    console.log("🔍 DEBUG: About to call processAIBuildRequest");
      processAIBuildRequest(projectId, request, project).catch(error => {
    console.error("🔍 DEBUG: processAIBuildRequest failed:", error);
    });
    console.log("🔍 DEBUG: processAIBuildRequest call completed");
    res.json({
      message: 'AI building process started',
      status: 'building'
    });

  } catch (error) {
    console.error('❌ Error starting AI build:', error);
    res.status(500).json({ error: 'Failed to start AI build' });
  }
});

// Record user feedback
app.post('/api/projects/:projectId/commits/:commitId/feedback', async (req, res) => {
  try {
    const { projectId, commitId } = req.params;
    const { feedback } = req.body;

    const project = await loadProject(projectId);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    project.userFeedback[commitId] = {
      ...feedback,
      timestamp: new Date().toISOString()
    };

    await saveProject(projectId, project);

    console.log(`👤 Feedback recorded for commit ${commitId}: ${feedback.type}`);

    res.json({ message: 'Feedback recorded successfully' });

  } catch (error) {
    console.error('❌ Error recording feedback:', error);
    res.status(500).json({ error: 'Failed to record feedback' });
  }
});

// Analyze GitHub repository
app.post('/api/analyze-repo', async (req, res) => {
  try {
    const { repoUrl, analysisType } = req.body;

    if (!repoUrl) {
      return res.status(400).json({ error: 'Repository URL is required' });
    }

    console.log(`🔍 Analyzing repository: ${repoUrl}`);

    // Extract owner and repo from URL
    const repoMatch = repoUrl.match(/github\.com\/([^\/]+)\/([^\/]+)/);
    if (!repoMatch) {
      return res.status(400).json({ error: 'Invalid GitHub repository URL' });
    }

    const [, owner, repo] = repoMatch;
    const projectId = uuidv4();

    // Create project for repository analysis
    const project = {
      id: projectId,
      type: 'github-analysis',
      repoUrl,
      owner,
      repo,
      analysisType: analysisType || 'overview',
      createdAt: new Date().toISOString(),
      files: {},
      commits: [],
      userFeedback: {},
      visualization: {
        fileTree: [],
        connections: [],
        highlights: []
      }
    };

    await saveProject(projectId, project);

    // Start repository analysis
    analyzeRepository(projectId, owner, repo, analysisType).catch(error => {
      console.error('❌ Repository analysis failed:', error);
    });

    res.json({
      projectId,
      project,
      message: 'Repository analysis started'
    });

  } catch (error) {
    console.error('❌ Error starting repository analysis:', error);
    res.status(500).json({ error: 'Failed to start repository analysis' });
  }
});

// Get real-time updates (SSE)
app.get('/api/projects/:projectId/stream', (req, res) => {
  const { projectId } = req.params;
  
  console.log(`🔍 DEBUG: SSE connection request for project: ${projectId}`);

  // Essential SSE headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Cache-Control',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });

  // Send initial connection confirmation
  const initialMessage = `data: ${JSON.stringify({ type: 'connected', projectId })}\n\n`;
  res.write(initialMessage);
  console.log(`🔍 DEBUG: Sent initial SSE message for project: ${projectId}`);

  // Store connection for broadcasting
  if (!projectConnections[projectId]) {
    projectConnections[projectId] = [];
  }
  projectConnections[projectId].push(res);
  console.log(`🔍 DEBUG: Stored SSE connection for project: ${projectId}`);

  // Keep connection alive with proper SSE format
  const heartbeat = setInterval(() => {
    try {
      const heartbeatMessage = `data: ${JSON.stringify({ type: 'heartbeat' })}\n\n`;
      res.write(heartbeatMessage);
    } catch (error) {
      console.log('🔍 DEBUG: Heartbeat failed, connection closed');
      clearInterval(heartbeat);
    }
  }, 30000);

  // Cleanup on disconnect
  req.on('close', () => {
    console.log(`🔍 DEBUG: SSE client disconnected for project: ${projectId}`);
    clearInterval(heartbeat);
    const connections = projectConnections[projectId] || [];
    const index = connections.indexOf(res);
    if (index !== -1) {
      connections.splice(index, 1);
    }
  });

  req.on('error', (error) => {
    console.log(`🔍 DEBUG: SSE connection error for project ${projectId}:`, error);
    clearInterval(heartbeat);
  });
});

// Add root route to prevent HTML error page
app.get('/', (req, res) => {
  res.json({ 
    message: 'Code Visualizer API Server',
    status: 'running',
    endpoints: ['/api/projects', '/api/projects/:id/build']
  });
});

// Helper Functions
async function saveProject(projectId, project) {
  const filePath = path.join(PROJECTS_DIR, `${projectId}.json`);
  await fs.writeFile(filePath, JSON.stringify(project, null, 2));
}

async function loadProject(projectId) {
  try {
    const filePath = path.join(PROJECTS_DIR, `${projectId}.json`);
    const data = await fs.readFile(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function broadcastToProject(projectId, data) {
  const connections = projectConnections[projectId] || [];
  console.log(`🔍 DEBUG: Broadcasting to ${connections.length} connections for project ${projectId}:`, data);
  
  const message = `data: ${JSON.stringify(data)}\n\n`;

  connections.forEach((res, index) => {
    try {
      res.write(message);
      console.log(`🔍 DEBUG: Sent message to connection ${index}`);
    } catch (error) {
      console.log(`🔍 DEBUG: Failed to send to connection ${index}:`, error);
      connections.splice(index, 1);
    }
  });
}

// AI Building Process
async function processAIBuildRequest(projectId, request, project) {
  try {
    console.log(`🤖 Processing: "${request}" for project ${projectId}`);
    
    // First, generate a technical design document
    console.log("🔍 DEBUG: About to generate design document");
    const designDoc = await generateDesignDocument(request, project, projectId);
    console.log("🔍 DEBUG: Design document completed:", designDoc);
    
    // Update project with design document
    project.designDocument = designDoc;
    await saveProject(projectId, project);
    
    // Broadcast design document
    broadcastToProject(projectId, {
      type: 'design-document',
      designDoc: designDoc
    });
    
    console.log("🔍 DEBUG: About to plan implementation");
    const plan = await planImplementation(request, project, projectId);
    console.log("🔍 DEBUG: Plan completed:", plan);

    for (let i = 0; i < plan.steps.length; i++) {
      const step = plan.steps[i];

      console.log(`📝 Executing step ${i + 1}/${plan.steps.length}: ${step.description}`);

      const result = await executeStep(step, project, projectId);

      const commit = {
        id: uuidv4(),
        message: step.description,
        explanation: result.explanation,
        files: result.files.map(f => f.path),
        timestamp: new Date().toISOString(),
        stepIndex: i + 1,
        totalSteps: plan.steps.length
      };

      result.files.forEach(file => {
        project.files[file.path] = {
          content: file.content,
          explanation: file.explanation,
          addedInCommit: commit.id,
          lastModified: commit.timestamp
        };
      });

      project.commits.push(commit);
      project.visualization = generateVisualization(project);

      await saveProject(projectId, project);

      broadcastToProject(projectId, {
        type: 'commit',
        commit: commit,
        project: project
      });

      await new Promise(resolve => setTimeout(resolve, 3000));
    }

    broadcastToProject(projectId, {
      type: 'completed',
      message: 'AI building process completed!',
      project: project
    });

    console.log(`✅ Completed AI build for project ${projectId}`);

  } catch (error) {
    console.error(`❌ Error in AI build process for project ${projectId}:`, error);
    broadcastToProject(projectId, {
      type: 'error',
      error: 'Failed to complete AI build process'
    });
  }
}

async function generateDesignDocument(request, project, projectId) {
  console.log(`📋 Generating design document for: "${request}"`);

  try {
    // Send initial design document message
    broadcastToProject(projectId, {
      type: 'ai-designing',
      phase: 'Creating Technical Design',
      design: 'Analyzing your request and creating a technical design document...\n\n'
    });

    const response = await anthropic.messages.create({
      model: "claude-3-haiku-20240307",
      max_tokens: 1500,
      stream: true,
      messages: [{
        role: "user",
        content: `You are a senior software architect. Create a comprehensive technical design document for this web application request: "${request}"

        Return a JSON object with this structure:
        {
          "title": "Project Title",
          "overview": "Brief description of what we're building",
          "architecture": {
            "frontend": "Description of frontend components and technologies",
            "backend": "Description of backend components (if needed)",
            "database": "Description of data storage (if needed)"
          },
          "components": [
            {
              "name": "Component Name",
              "purpose": "What this component does",
              "technologies": ["HTML", "CSS", "JavaScript"],
              "dependencies": ["Other components this depends on"]
            }
          ],
          "userFlow": [
            {
              "step": 1,
              "action": "User action",
              "result": "What happens",
              "component": "Which component handles this"
            }
          ],
          "fileStructure": [
            {
              "path": "filename.html",
              "purpose": "What this file does",
              "keyFeatures": ["Feature 1", "Feature 2"]
            }
          ],
          "learningObjectives": [
            "What the user will learn from this project"
          ]
        }

        Focus on teaching web development fundamentals and breaking down the project into understandable components.`
      }]
    });

    let fullResponse = '';
    
    for await (const chunk of response) {
      if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
        fullResponse += chunk.delta.text;
        
        // Broadcast the streaming response
        broadcastToProject(projectId, {
          type: 'ai-designing',
          phase: 'Creating Technical Design',
          design: fullResponse
        });
      }
    }

    console.log('🔍 DEBUG: Full Claude design response:', fullResponse);
    
    // Parse the JSON response - handle backticks and template literals
    const jsonMatch = fullResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        // Clean up the JSON by escaping backticks and fixing template literals
        let cleanedJson = jsonMatch[0];
        cleanedJson = cleanedJson.replace(/`/g, '\\`');
        cleanedJson = cleanedJson.replace(/\\`([^`]*)\\\`/g, '`$1`');
        
        const designDoc = JSON.parse(cleanedJson);
        console.log('🔍 DEBUG: Parsed design document:', designDoc);
        return designDoc;
      } catch (parseError) {
        console.error('❌ JSON parsing error:', parseError);
        console.log('🔍 DEBUG: Raw response that failed to parse:', fullResponse);
        throw new Error('Failed to parse Claude response as JSON');
      }
    } else {
      throw new Error('No valid JSON found in Claude response');
    }
  } catch (error) {
    console.error('❌ Error calling Claude API for design document:', error);
    // Fallback to mock design document
    console.log('🔄 Falling back to mock design document');
    return {
      title: "Web Application",
      overview: "A web application built with HTML, CSS, and JavaScript",
      architecture: {
        frontend: "HTML for structure, CSS for styling, JavaScript for interactivity",
        backend: "No backend required for this project",
        database: "No database required for this project"
      },
      components: [
        {
          name: "Main Page",
          purpose: "The primary interface users interact with",
          technologies: ["HTML", "CSS", "JavaScript"],
          dependencies: []
        }
      ],
      userFlow: [
        {
          step: 1,
          action: "User opens the application",
          result: "Application loads and displays interface",
          component: "Main Page"
        }
      ],
      fileStructure: [
        {
          path: "index.html",
          purpose: "Main HTML structure",
          keyFeatures: ["Basic HTML structure", "Content organization"]
        }
      ],
      learningObjectives: [
        "Learn HTML structure and semantics",
        "Understand CSS styling and layout",
        "Practice JavaScript interactivity"
      ]
    };
  }
}

async function analyzeRepository(projectId, owner, repo, analysisType) {
  console.log(`🔍 Starting repository analysis for ${owner}/${repo}`);

  try {
    // Send initial analysis message
    broadcastToProject(projectId, {
      type: 'repo-analysis',
      phase: 'Analyzing Repository',
      analysis: `Starting analysis of ${owner}/${repo}...\n\n`
    });

    const response = await anthropic.messages.create({
      model: "claude-3-haiku-20240307",
      max_tokens: 2000,
      stream: true,
      messages: [{
        role: "user",
        content: `You are a senior software architect. Analyze this GitHub repository: ${owner}/${repo}

        Provide a comprehensive analysis including:
        - Repository overview and purpose
        - Technology stack and architecture
        - Key components and their relationships
        - File structure and organization
        - Code patterns and best practices used
        - Learning opportunities for developers

        Return a JSON object with this structure:
        {
          "title": "Repository Analysis: repo-name",
          "overview": "What this repository does and its purpose",
          "techStack": ["technology1", "technology2", "technology3"],
          "architecture": {
            "type": "Architecture pattern used",
            "description": "How the system is organized"
          },
          "keyComponents": [
            {
              "name": "Component Name",
              "purpose": "What this component does",
              "files": ["file1.js", "file2.js"],
              "dependencies": ["other components"]
            }
          ],
          "fileStructure": [
            {
              "path": "src/components/",
              "purpose": "What this directory contains",
              "keyFiles": ["file1.js", "file2.js"],
              "importance": "high/medium/low"
            }
          ],
          "patterns": [
            "Design patterns used in this codebase"
          ],
          "learningOpportunities": [
            "What developers can learn from this repository"
          ],
          "complexity": "beginner/intermediate/advanced",
          "recommendations": [
            "Suggestions for understanding this codebase"
          ]
        }

        Focus on making this educational and helping developers understand how real-world projects are structured.`
      }]
    });

    let fullResponse = '';
    
    for await (const chunk of response) {
      if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
        fullResponse += chunk.delta.text;
        
        // Broadcast the streaming response
        broadcastToProject(projectId, {
          type: 'repo-analysis',
          phase: 'Analyzing Repository',
          analysis: fullResponse
        });
      }
    }

    console.log('🔍 DEBUG: Full repository analysis response:', fullResponse);
    
    // Parse the JSON response
    const jsonMatch = fullResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        let cleanedJson = jsonMatch[0];
        cleanedJson = cleanedJson.replace(/`/g, '\\`');
        cleanedJson = cleanedJson.replace(/\\`([^`]*)\\\`/g, '`$1`');
        
        const analysis = JSON.parse(cleanedJson);
        console.log('🔍 DEBUG: Parsed repository analysis:', analysis);
        
        // Update project with analysis
        const project = await loadProject(projectId);
        if (project) {
          project.analysis = analysis;
          project.visualization = generateRepoVisualization(analysis);
          await saveProject(projectId, project);
          
          // Broadcast final analysis
          broadcastToProject(projectId, {
            type: 'repo-analysis-complete',
            analysis: analysis,
            project: project
          });
        }
        
        return analysis;
      } catch (parseError) {
        console.error('❌ JSON parsing error:', parseError);
        throw new Error('Failed to parse repository analysis response');
      }
    } else {
      throw new Error('No valid JSON found in analysis response');
    }
  } catch (error) {
    console.error('❌ Error analyzing repository:', error);
    broadcastToProject(projectId, {
      type: 'repo-analysis-error',
      error: 'Failed to analyze repository'
    });
    throw error;
  }
}

function generateRepoVisualization(analysis) {
  const fileTree = [];
  const connections = [];
  
  // Generate file tree from file structure
  if (analysis.fileStructure) {
    analysis.fileStructure.forEach(item => {
      fileTree.push({
        path: item.path,
        type: item.path.endsWith('/') ? 'directory' : 'file',
        importance: item.importance,
        purpose: item.purpose
      });
    });
  }
  
  // Generate connections between components
  if (analysis.keyComponents) {
    analysis.keyComponents.forEach(component => {
      if (component.dependencies) {
        component.dependencies.forEach(dep => {
          connections.push({
            from: component.name,
            to: dep,
            type: 'dependency'
          });
        });
      }
    });
  }
  
  return {
    fileTree,
    connections,
    highlights: analysis.keyComponents?.map(c => c.name) || []
  };
}

async function planImplementation(request, project, projectId) {
  console.log(`🧠 Planning implementation for: "${request}"`);

  try {
    // Send initial planning message
    broadcastToProject(projectId, {
      type: 'ai-planning',
      phase: 'Planning Implementation',
      plan: 'Starting to analyze your request and break it down into teachable steps...\n\n'
    });

    const response = await anthropic.messages.create({
      model: "claude-3-haiku-20240307",
      max_tokens: 1000,
      stream: true,
      messages: [{
        role: "user",
        content: `You are a coding tutor. Break down this request into 3-5 teachable steps for building a web application: "${request}"

        Return a JSON object with this structure:
        {
          "steps": [
            {
              "description": "Step description",
              "goal": "What this step accomplishes",
              "concepts": ["concept1", "concept2", "concept3"]
            }
          ],
          "reasoning": "Why this approach is good for learning",
          "estimatedCommits": 3
        }

        Focus on teaching web development fundamentals (HTML, CSS, JavaScript) in a logical order.`
      }]
    });

    let fullResponse = '';
    
    for await (const chunk of response) {
      if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
        fullResponse += chunk.delta.text;
        
        // Broadcast the streaming response
        broadcastToProject(projectId, {
          type: 'ai-planning',
          phase: 'Planning Implementation',
          plan: fullResponse
        });
      }
    }

    console.log('🔍 DEBUG: Full Claude response:', fullResponse);
    
    // Parse the JSON response - handle backticks and template literals
    const jsonMatch = fullResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        // Clean up the JSON by escaping backticks and fixing template literals
        let cleanedJson = jsonMatch[0];
        cleanedJson = cleanedJson.replace(/`/g, '\\`');
        cleanedJson = cleanedJson.replace(/\\`([^`]*)\\\`/g, '`$1`');
        
        const plan = JSON.parse(cleanedJson);
        console.log('🔍 DEBUG: Parsed plan:', plan);
        return plan;
      } catch (parseError) {
        console.error('❌ JSON parsing error:', parseError);
        console.log('🔍 DEBUG: Raw response that failed to parse:', fullResponse);
        throw new Error('Failed to parse Claude response as JSON');
      }
    } else {
      throw new Error('No valid JSON found in Claude response');
    }
  } catch (error) {
    console.error('❌ Error calling Claude API:', error);
    // Fallback to mock implementation
    console.log('🔄 Falling back to mock implementation');
    return {
      steps: [
        {
          description: 'Initialize project structure',
          goal: 'Create the foundation files for the web application',
          concepts: ['project structure', 'HTML', 'CSS', 'JavaScript']
        },
        {
          description: 'Build main application interface',
          goal: 'Create the primary user interface',
          concepts: ['UI design', 'user experience', 'responsive layout']
        },
        {
          description: 'Add core functionality',
          goal: 'Implement the main features requested',
          concepts: ['interactive features', 'user interaction', 'application logic']
        }
      ],
      reasoning: 'Breaking into teachable steps',
      estimatedCommits: 3
    };
  }
}

async function executeStep(step, project, projectId) {
  console.log(`🔍 DEBUG: Executing step with Claude: ${step.description}`);
  
  try {
    // Send initial code generation message
    broadcastToProject(projectId, {
      type: 'ai-generating',
      phase: 'Generating Code',
      step: `Generating code for: ${step.description}\n\nGoal: ${step.goal}\nConcepts: ${step.concepts.join(', ')}\n\n`
    });

    const response = await anthropic.messages.create({
      model: "claude-3-haiku-20240307",
      max_tokens: 2000,
      stream: true,
      messages: [{
        role: "user",
        content: `You are a coding tutor. For this step: "${step.description}"

        Goal: ${step.goal}
        Concepts to teach: ${step.concepts.join(', ')}

        Generate the actual code files needed for this step. Return a JSON object with this structure:
        {
          "files": [
            {
              "path": "filename.html",
              "content": "actual HTML content",
              "explanation": "What this file does"
            }
          ],
          "explanation": {
            "simple": "Simple explanation of what we just did",
            "expandable": {
              "Why this approach?": "Why we chose this approach",
              "What other ways could work?": "Alternative approaches",
              "How does this work technically?": "Technical explanation",
              "What happens next?": "What we'll do next"
            }
          }
        }

        Generate real, working code that implements the requested functionality. Focus on clean, educational code that teaches the concepts mentioned.`
      }]
    });

    let fullResponse = '';
    
    for await (const chunk of response) {
      if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
        fullResponse += chunk.delta.text;
        
        // Broadcast the streaming response
        broadcastToProject(projectId, {
          type: 'ai-generating',
          phase: 'Generating Code',
          step: fullResponse
        });
      }
    }

    console.log('🔍 DEBUG: Full Claude code generation response:', fullResponse);
    
    // Parse the JSON response - handle backticks and template literals
    const jsonMatch = fullResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        // Clean up the JSON by escaping backticks and fixing template literals
        let cleanedJson = jsonMatch[0];
        cleanedJson = cleanedJson.replace(/`/g, '\\`');
        cleanedJson = cleanedJson.replace(/\\`([^`]*)\\\`/g, '`$1`');
        
        const result = JSON.parse(cleanedJson);
        console.log('🔍 DEBUG: Parsed code generation result:', result);
        return result;
      } catch (parseError) {
        console.error('❌ JSON parsing error:', parseError);
        console.log('🔍 DEBUG: Raw response that failed to parse:', fullResponse);
        throw new Error('Failed to parse Claude response as JSON');
      }
    } else {
      throw new Error('No valid JSON found in Claude response');
    }
  } catch (error) {
    console.error('❌ Error calling Claude API for code generation:', error);
    // Fallback to mock implementation
    console.log('🔄 Falling back to mock code generation');
    
    const files = [];
    const explanation = {
      simple: step.description,
      expandable: {
        'Why this approach?': step.goal,
        'What other ways could work?': 'There are other approaches, but this one is beginner-friendly',
        'How does this work technically?': `This introduces: ${step.concepts.join(', ')}`,
        'What happens next?': 'This sets up the foundation for the next features'
      }
    };

    if (step.description.includes('HTML') || step.description.includes('structure')) {
      files.push(generateHTMLFile(step, project));
    }
    if (step.description.includes('CSS') || step.description.includes('styling')) {
      files.push(generateCSSFile(step, project));
    }
    if (step.description.includes('JavaScript') || step.description.includes('functionality')) {
      files.push(generateJSFile(step, project));
    }

    if (files.length === 0) {
      files.push(generateHTMLFile(step, project));
      files.push(generateCSSFile(step, project));
      files.push(generateJSFile(step, project));
    }

    return { files, explanation };
  }
}

function generateHTMLFile(step, project) {
  let content = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>My App</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <div class="container">
        <h1>Welcome to My App</h1>
        <p>This is your new web application!</p>
    </div>
    <script src="script.js"></script>
</body>
</html>`;

  if (step.description.includes('todo')) {
    content = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Todo App</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <div class="container">
        <h1>My Todo App</h1>
        <div class="todo-input">
            <input type="text" id="todoInput" placeholder="Add a new task...">
            <button id="addBtn">Add Task</button>
        </div>
        <ul id="todoList"></ul>
    </div>
    <script src="script.js"></script>
</body>
</html>`;
  }

  return {
    path: 'index.html',
    content,
    explanation: 'Main webpage that users will see and interact with',
    isNew: !project.files['index.html']
  };
}

function generateCSSFile(step, project) {
  const content = `/* App Styles */
body {
    font-family: Arial, sans-serif;
    line-height: 1.6;
    margin: 0;
    padding: 20px;
    background-color: #f4f4f4;
}

.container {
    max-width: 800px;
    margin: 0 auto;
    background: white;
    padding: 30px;
    border-radius: 10px;
    box-shadow: 0 0 10px rgba(0,0,0,0.1);
}

h1 {
    color: #333;
    text-align: center;
}

.todo-input {
    display: flex;
    gap: 10px;
    margin-bottom: 20px;
}

#todoInput {
    flex: 1;
    padding: 10px;
    border: 2px solid #ddd;
    border-radius: 5px;
    font-size: 16px;
}

#addBtn {
    padding: 10px 20px;
    background: #007bff;
    color: white;
    border: none;
    border-radius: 5px;
    cursor: pointer;
}

#todoList {
    list-style: none;
    padding: 0;
}

.todo-item {
    background: #f8f9fa;
    padding: 15px;
    margin: 10px 0;
    border-radius: 5px;
}`;

  return {
    path: 'style.css',
    content,
    explanation: 'Styles that make the webpage look good and user-friendly',
    isNew: !project.files['style.css']
  };
}

function generateJSFile(step, project) {
  const content = `// App JavaScript
document.addEventListener('DOMContentLoaded', function() {
    console.log('App loaded successfully!');

    const todoInput = document.getElementById('todoInput');
    const addBtn = document.getElementById('addBtn');
    const todoList = document.getElementById('todoList');

    let todos = [];

    function addTodo() {
        const text = todoInput.value.trim();
        if (text === '') return;

        const todo = {
            id: Date.now(),
            text: text,
            completed: false
        };

        todos.push(todo);
        todoInput.value = '';
        renderTodos();
    }

    function renderTodos() {
        todoList.innerHTML = '';
        todos.forEach(todo => {
            const li = document.createElement('li');
            li.className = 'todo-item';
            li.textContent = todo.text;
            todoList.appendChild(li);
        });
    }

    if (addBtn) {
        addBtn.addEventListener('click', addTodo);
    }

    if (todoInput) {
        todoInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') addTodo();
        });
    }
});`;

  return {
    path: 'script.js',
    content,
    explanation: 'JavaScript code that makes the webpage interactive',
    isNew: !project.files['script.js']
  };
}

function generateVisualization(project) {
  const files = Object.keys(project.files);

  return {
    fileTree: files.map(path => ({
      path,
      type: path.endsWith('.html') ? 'html' :
            path.endsWith('.css') ? 'css' :
            path.endsWith('.js') ? 'javascript' : 'other'
    })),
    connections: [
      { from: 'index.html', to: 'style.css', reason: 'styling' },
      { from: 'index.html', to: 'script.js', reason: 'functionality' }
    ].filter(conn => files.includes(conn.from) && files.includes(conn.to)),
    highlights: files.slice(-2)
  };
}

// Start server
async function startServer() {
  await initializeStorage();

  app.listen(PORT, () => {
    console.log(`🚀 Code Visualizer server running on port ${PORT}`);
    console.log(`📊 API endpoints available at http://localhost:${PORT}/api`);
  });
}

startServer().catch(error => {
  console.error('❌ Failed to start server:', error);
  process.exit(1);
});

// Catch-all route for debugging
app.get('*', (req, res) => {
  res.status(404).json({ 
    error: 'Endpoint not found',
    available: ['/api/projects', '/api/projects/:id/build'],
    requested: req.path
  });
});